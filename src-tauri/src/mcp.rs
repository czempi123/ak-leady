//! Konektor pro Claude Desktop (MCP přes stdin/stdout).
//! Spuštění: `AK Leady.exe --mcp --user "Jan Novák"` (volitelně `--data O:\CRM\_data`).
//! Claude tak může hledat leady, zakládat je (třeba z fotky vizitky) a ukládat rešerše.
//! Poznámky a historie kontaktu se do AI neposílají nikdy, kontaktní údaje jen při zakládání.

use serde_json::{Map, Value, json};
use std::collections::HashMap;
use std::io::{BufRead, Write};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};
use unicode_normalization::UnicodeNormalization;

const STAGES: [&str; 5] = ["Nový kontakt", "Kontaktován", "Schůzka", "Nabídka", "Klient"];

/// Stejný název složky jako `userDir` v aplikaci (src/core/storage.ts).
pub fn user_dir(user: &str) -> String {
    let stripped: String = user.nfd().filter(|c| !('\u{0300}'..='\u{036f}').contains(c)).collect();
    let mut out = String::new();
    let mut in_bad = false;
    for c in stripped.chars() {
        if c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-') {
            out.push(c);
            in_bad = false;
        } else if !in_bad {
            out.push('_');
            in_bad = true;
        }
    }
    let trimmed = out.trim_matches(|c| c == '.' || c == '_').to_lowercase();
    if trimmed.is_empty() { "uzivatel".into() } else { trimmed }
}

fn now_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

/// Datum (rok, měsíc, den) v UTC z ms od epochy (algoritmus H. Hinnanta).
fn civil(ts: u64) -> (i64, i64, i64) {
    let z = (ts / 86_400_000) as i64 + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    (yoe + era * 400 + i64::from(m <= 2), m, d)
}

/// Měsíční soubor deníku podle času (UTC), stejně jako `journalFileName`.
fn journal_file(ts: u64) -> String {
    let (y, m, _) = civil(ts);
    format!("{y}-{m:02}.jsonl")
}

fn today(ts: u64) -> String {
    let (y, m, d) = civil(ts);
    format!("{y}-{m:02}-{d:02}")
}

/// Lead složený z deníků (poslední zápis vyhrává po polích).
type Entity = Map<String, Value>;

struct Store {
    base: PathBuf,
    user: String,
}

impl Store {
    fn events(&self) -> Result<Vec<Value>, String> {
        let texts = crate::read_journals(&self.base, &crate::ReadCache::default(), true)?;
        Ok(texts
            .iter()
            .flat_map(|t| t.lines())
            .filter_map(|l| serde_json::from_str::<Value>(l.trim()).ok())
            .filter(|e| e.get("id").is_some_and(Value::is_string) && e.get("ts").is_some_and(Value::is_number))
            .collect())
    }

    fn entities(&self, kind: &str) -> Result<HashMap<String, Entity>, String> {
        let mut seen = std::collections::HashSet::new();
        // pole -> (hodnota, ts, user, id)
        let mut ents: HashMap<String, HashMap<String, (Value, u64, String, String)>> = HashMap::new();
        for e in self.events()? {
            let id = e["id"].as_str().unwrap_or_default().to_string();
            if !seen.insert(id.clone()) || e["entity"] != kind {
                continue;
            }
            let ts = e["ts"].as_u64().unwrap_or(0);
            let user = e["user"].as_str().unwrap_or_default().to_string();
            let Some(eid) = e["entityId"].as_str() else { continue };
            let Some(fields) = e["fields"].as_object() else { continue };
            let ent = ents.entry(eid.to_string()).or_default();
            for (k, v) in fields {
                let newer = match ent.get(k) {
                    None => true,
                    Some((_, cts, cu, cid)) => (ts, &user, &id) > (*cts, cu, cid),
                };
                if newer {
                    ent.insert(k.clone(), (v.clone(), ts, user.clone(), id.clone()));
                }
            }
        }
        Ok(ents
            .into_iter()
            .map(|(id, f)| {
                let mut m: Entity = f.into_iter().map(|(k, (v, ..))| (k, v)).collect();
                m.insert("id".into(), Value::String(id.clone()));
                (id, m)
            })
            .filter(|(_, m)| m.get("deleted") != Some(&Value::Bool(true)))
            .collect())
    }

    fn write(&self, entity: &str, entity_id: &str, fields: Value) -> Result<(), String> {
        let ts = now_ms();
        let e = json!({
            "id": uuid::Uuid::new_v4().to_string(),
            "ts": ts,
            "user": self.user,
            "entity": entity,
            "entityId": entity_id,
            "fields": fields,
        });
        crate::append_journal(&self.base, &user_dir(&self.user), &journal_file(ts), &format!("{e}\n"))
    }
}

fn s<'a>(m: &'a Entity, k: &str) -> &'a str {
    m.get(k).and_then(Value::as_str).unwrap_or("")
}

fn norm(t: &str) -> String {
    t.nfd().filter(|c| !('\u{0300}'..='\u{036f}').contains(c)).collect::<String>().to_lowercase()
}

/// Veřejný výpis leadu pro AI: bez kontaktů, poznámek a historie.
fn public(l: &Entity) -> Value {
    let stage = l.get("stage").and_then(Value::as_u64).unwrap_or(0) as usize;
    json!({
        "id": s(l, "id"), "jmeno": s(l, "name"), "pozice": s(l, "role"), "firma": s(l, "firm"),
        "ico": s(l, "ico"), "web": s(l, "web"), "obor": s(l, "obor"), "kde_jsme_se_potkali": s(l, "met"),
        "datum_setkani": s(l, "metDate"), "stav": STAGES.get(stage).copied().unwrap_or(""),
        "dalsi_krok": s(l, "next"), "termin": s(l, "due"), "vlastnik": s(l, "owner"),
        "stitky": l.get("tags").cloned().unwrap_or(json!([])), "reserse": s(l, "research"),
    })
}

fn tools() -> Value {
    let str_prop = |d: &str| json!({"type": "string", "description": d});
    json!([
        {
            "name": "najit_leady",
            "description": "Najde leady v CRM advokátní kanceláře podle jména, firmy, IČO, akce nebo štítku. Bez dotazu vrátí posledních 50. Vrací jen obchodní údaje (bez kontaktů a poznámek).",
            "inputSchema": {"type": "object", "properties": {"dotaz": str_prop("Hledaný text, nepovinné")}}
        },
        {
            "name": "pridat_lead",
            "description": "Založí nový lead (kontakt), například z fotky vizitky. Nejdřív zkontroluje duplicity; když nějakou najde, lead nezaloží a vrátí ji. Pak se zeptej uživatele a případně zavolej znovu s vytvorit_i_pres_duplicitu=true.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "jmeno": str_prop("Jméno včetně titulů"),
                    "pozice": str_prop("Pozice"),
                    "firma": str_prop("Firma včetně právní formy"),
                    "ico": str_prop("IČO, jen pokud je známé"),
                    "email": str_prop("Email"),
                    "telefon": str_prop("Telefon"),
                    "web": str_prop("Web"),
                    "obor": str_prop("Obor firmy"),
                    "kde_jsme_se_potkali": str_prop("Akce nebo doporučení"),
                    "datum_setkani": str_prop("YYYY-MM-DD, výchozí dnes"),
                    "dalsi_krok": str_prop("Další krok, nepovinné"),
                    "termin": str_prop("Termín dalšího kroku YYYY-MM-DD"),
                    "stitky": {"type": "array", "items": {"type": "string"}, "description": "Oblasti zájmu"},
                    "vytvorit_i_pres_duplicitu": {"type": "boolean"}
                }
            }
        },
        {
            "name": "ulozit_resersi",
            "description": "Uloží k leadu výsledek rešerše firmy (stručně, v bodech, se zdroji). Přepíše předchozí rešerši.",
            "inputSchema": {"type": "object", "properties": {"id": str_prop("Id leadu z najit_leady"), "text": str_prop("Text rešerše")}, "required": ["id", "text"]}
        }
    ])
}

fn arg<'a>(a: &'a Value, k: &str) -> &'a str {
    a.get(k).and_then(Value::as_str).map(str::trim).unwrap_or("")
}

fn call(store: &Store, name: &str, a: &Value) -> Result<String, String> {
    match name {
        "najit_leady" => {
            let q = norm(arg(a, "dotaz"));
            let mut leads: Vec<Entity> = store.entities("lead")?.into_values().collect();
            leads.sort_by_key(|l| std::cmp::Reverse(l.get("createdAt").and_then(Value::as_u64).unwrap_or(0)));
            let hits: Vec<Value> = leads
                .iter()
                .filter(|l| {
                    let hay = norm(&format!("{} {} {} {} {} {}", s(l, "name"), s(l, "firm"), s(l, "ico"), s(l, "met"), s(l, "obor"), l.get("tags").map(|t| t.to_string()).unwrap_or_default()));
                    q.split_whitespace().all(|w| hay.contains(w))
                })
                .take(50)
                .map(public)
                .collect();
            Ok(serde_json::to_string_pretty(&hits).unwrap_or_default())
        }
        "pridat_lead" => {
            let (name, firm) = (arg(a, "jmeno"), arg(a, "firma"));
            if name.is_empty() && firm.is_empty() {
                return Err("Chybí jméno nebo firma.".into());
            }
            let digits = |t: &str| t.chars().filter(char::is_ascii_digit).collect::<String>();
            let (email, tel, ico) = (norm(arg(a, "email")), digits(arg(a, "telefon")), digits(arg(a, "ico")));
            let tel9 = if tel.len() >= 9 { &tel[tel.len() - 9..] } else { "" };
            if a.get("vytvorit_i_pres_duplicitu") != Some(&Value::Bool(true)) {
                let dups: Vec<Value> = store
                    .entities("lead")?
                    .values()
                    .filter(|l| {
                        let lt = digits(s(l, "tel"));
                        (!email.is_empty() && norm(s(l, "email")) == email)
                            || (!tel9.is_empty() && lt.ends_with(tel9))
                            || (!name.is_empty() && norm(s(l, "name")) == norm(name))
                            || (ico.len() >= 6 && digits(s(l, "ico")) == ico && norm(s(l, "name")) == norm(name))
                    })
                    .map(public)
                    .collect();
                if !dups.is_empty() {
                    return Ok(format!(
                        "Lead NEBYL založen, v CRM už je podobný kontakt:\n{}\nZeptej se uživatele, zda jde o jiného člověka.",
                        serde_json::to_string_pretty(&dups).unwrap_or_default()
                    ));
                }
            }
            let id = uuid::Uuid::new_v4().to_string();
            let now = now_ms();
            let met = arg(a, "kde_jsme_se_potkali");
            let met_date = match arg(a, "datum_setkani") {
                "" => today(now),
                d => d.to_string(),
            };
            let tags: Vec<String> = a
                .get("stitky")
                .and_then(Value::as_array)
                .map(|t| t.iter().filter_map(Value::as_str).map(str::to_string).collect())
                .unwrap_or_default();
            let next = arg(a, "dalsi_krok");
            store.write(
                "lead",
                &id,
                json!({
                    "owner": store.user, "name": name, "role": arg(a, "pozice"), "firm": firm, "ico": ico,
                    "email": arg(a, "email"), "tel": arg(a, "telefon"), "web": arg(a, "web"), "obor": arg(a, "obor"),
                    "met": met, "metDate": met_date, "stage": 0, "next": next,
                    "due": if next.is_empty() { "" } else { arg(a, "termin") }, "dueTime": "", "tags": tags, "createdAt": now,
                }),
            )?;
            if !met.is_empty() {
                store.write(
                    "interaction",
                    &uuid::Uuid::new_v4().to_string(),
                    json!({"leadId": id, "date": met_date, "channel": "Setkání", "text": met, "author": store.user, "createdAt": now}),
                )?;
            }
            Ok(format!("Lead založen (id {id}). V aplikaci se objeví po synchronizaci."))
        }
        "ulozit_resersi" => {
            let (id, text) = (arg(a, "id"), arg(a, "text"));
            if !store.entities("lead")?.contains_key(id) {
                return Err(format!("Lead {id} neexistuje."));
            }
            store.write("lead", id, json!({"research": text}))?;
            Ok("Rešerše uložena.".into())
        }
        _ => Err(format!("Neznámý nástroj {name}")),
    }
}

fn handle(store: &Store, msg: &Value) -> Option<Value> {
    let id = msg.get("id")?.clone();
    let method = msg.get("method").and_then(Value::as_str).unwrap_or("");
    let result = match method {
        "initialize" => {
            let version = msg["params"]["protocolVersion"].as_str().unwrap_or("2025-06-18");
            Ok(json!({
                "protocolVersion": version,
                "capabilities": {"tools": {}},
                "serverInfo": {"name": "ak-leady", "version": env!("CARGO_PKG_VERSION")},
                "instructions": "CRM leadů advokátní kanceláře AK Třinec. Odpovídej česky."
            }))
        }
        "ping" => Ok(json!({})),
        "tools/list" => Ok(json!({"tools": tools()})),
        "tools/call" => {
            let name = msg["params"]["name"].as_str().unwrap_or("");
            let args = msg["params"].get("arguments").cloned().unwrap_or(json!({}));
            Ok(match call(store, name, &args) {
                Ok(text) => json!({"content": [{"type": "text", "text": text}]}),
                Err(e) => json!({"content": [{"type": "text", "text": e}], "isError": true}),
            })
        }
        _ => Err(json!({"code": -32601, "message": format!("Neznámá metoda {method}")})),
    };
    Some(match result {
        Ok(r) => json!({"jsonrpc": "2.0", "id": id, "result": r}),
        Err(e) => json!({"jsonrpc": "2.0", "id": id, "error": e}),
    })
}

fn flag(args: &[String], name: &str) -> Option<String> {
    args.iter().position(|a| a == name).and_then(|i| args.get(i + 1)).cloned()
}

/// Spustí MCP server; vrací se po zavření vstupu.
pub fn run(args: &[String]) {
    let base = flag(args, "--data").unwrap_or_else(crate::data_dir_default);
    let user = flag(args, "--user")
        .or_else(|| std::env::var("USERNAME").ok())
        .unwrap_or_else(|| "uzivatel".into());
    let store = Store { base: Path::new(&base).to_path_buf(), user };
    let stdin = std::io::stdin();
    let mut out = std::io::stdout();
    for line in stdin.lock().lines() {
        let Ok(line) = line else { break };
        if line.trim().is_empty() {
            continue;
        }
        let reply = match serde_json::from_str::<Value>(&line) {
            Ok(msg) => handle(&store, &msg),
            Err(_) => Some(json!({"jsonrpc": "2.0", "id": null, "error": {"code": -32700, "message": "Neplatný JSON"}})),
        };
        if let Some(r) = reply {
            let _ = writeln!(out, "{r}");
            let _ = out.flush();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn user_dir_matches_app() {
        assert_eq!(user_dir("Vojtěch Czempka"), "vojtech_czempka");
        assert_eq!(user_dir("../.."), "uzivatel");
        assert_eq!(user_dir(""), "uzivatel");
    }

    #[test]
    fn dates() {
        assert_eq!(journal_file(1_796_083_200_000), "2026-12.jsonl"); // 2026-12-01
        assert_eq!(journal_file(1_796_083_199_999), "2026-11.jsonl");
        assert_eq!(today(1_796_083_200_000 + 4 * 86_400_000), "2026-12-05");
    }

    #[test]
    fn create_find_and_research() {
        let tmp = tempfile::tempdir().unwrap();
        let store = Store { base: tmp.path().to_path_buf(), user: "Eva Malá".into() };
        let r = call(&store, "pridat_lead", &json!({"jmeno": "Jan Novák", "firma": "Alfa s.r.o.", "telefon": "+420 603 111 222", "kde_jsme_se_potkali": "Ples"})).unwrap();
        assert!(r.starts_with("Lead založen"));
        let dup = call(&store, "pridat_lead", &json!({"jmeno": "Petr Jiný", "telefon": "603111222"})).unwrap();
        assert!(dup.contains("NEBYL"));
        let found: Vec<Value> = serde_json::from_str(&call(&store, "najit_leady", &json!({"dotaz": "alfa"})).unwrap()).unwrap();
        assert_eq!(found.len(), 1);
        assert_eq!(found[0]["stav"], "Nový kontakt");
        assert!(found[0].get("telefon").is_none(), "kontakty do AI nejdou");
        let id = found[0]["id"].as_str().unwrap();
        call(&store, "ulozit_resersi", &json!({"id": id, "text": "Výroba"})).unwrap();
        let again: Vec<Value> = serde_json::from_str(&call(&store, "najit_leady", &json!({})).unwrap()).unwrap();
        assert_eq!(again[0]["reserse"], "Výroba");
        assert!(tmp.path().join("eva_mala").is_dir());
        assert_eq!(store.entities("interaction").unwrap().len(), 1);
    }

    #[test]
    fn protocol() {
        let tmp = tempfile::tempdir().unwrap();
        let store = Store { base: tmp.path().to_path_buf(), user: "Eva".into() };
        let init = handle(&store, &json!({"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2025-06-18"}})).unwrap();
        assert_eq!(init["result"]["protocolVersion"], "2025-06-18");
        assert!(handle(&store, &json!({"jsonrpc": "2.0", "method": "notifications/initialized"})).is_none());
        let list = handle(&store, &json!({"jsonrpc": "2.0", "id": 2, "method": "tools/list"})).unwrap();
        assert_eq!(list["result"]["tools"].as_array().unwrap().len(), 3);
        let bad = handle(&store, &json!({"jsonrpc": "2.0", "id": 3, "method": "nic"})).unwrap();
        assert_eq!(bad["error"]["code"], -32601);
    }
}
