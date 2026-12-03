//! Desktopová část: čtení a zápis deníků změn na O disku, otevření termínu v Outlooku.
//! Každý uživatel připisuje jen do své složky `<data>/<uzivatel>/YYYY-MM.jsonl`,
//! takže dva počítače nikdy nezapisují do stejného souboru.

use std::collections::HashMap;
use std::fs::{self, OpenOptions};
use std::io::{Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

pub mod bridge;
mod files;
mod netcheck;
mod notify;
pub mod mcp;

/// Délky souborů při posledním čtení; nezměněné soubory se znovu nečtou.
#[derive(Default)]
pub(crate) struct ReadCache(Mutex<HashMap<PathBuf, u64>>);

/// Povolený název složky nebo souboru (žádné cesty, žádné "..").
fn safe_name(s: &str) -> Result<&str, String> {
    let ok = !s.is_empty()
        && s.len() <= 120
        && !s.starts_with('.')
        && s.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-'));
    if ok { Ok(s) } else { Err(format!("Neplatný název: {s}")) }
}

fn err(context: &str, path: &Path, e: std::io::Error) -> String {
    format!("{context} {}: {e}", path.display())
}

/// Přečte deníky všech uživatelů. Vrací obsah souborů, které se od minulého čtení změnily
/// (nebo všech, když `full`). Chybějící složka dat znamená chybu, aby aplikace hlásila offline.
pub(crate) fn read_journals(base: &Path, cache: &ReadCache, full: bool) -> Result<Vec<String>, String> {
    let entries = fs::read_dir(base).map_err(|e| err("Nelze otevřít", base, e))?;
    let mut seen = cache.0.lock().map_err(|_| "Interní chyba".to_string())?;
    if full {
        seen.clear();
    }
    let mut out = Vec::new();
    for dir in entries.flatten() {
        if !dir.file_type().map(|t| t.is_dir()).unwrap_or(false) {
            continue;
        }
        let Ok(files) = fs::read_dir(dir.path()) else { continue };
        for f in files.flatten() {
            let path = f.path();
            if path.extension().and_then(|e| e.to_str()) != Some("jsonl") {
                continue;
            }
            let Ok(meta) = f.metadata() else { continue };
            let len = meta.len();
            if seen.get(&path) == Some(&len) {
                continue;
            }
            match fs::read_to_string(&path) {
                Ok(text) => {
                    seen.insert(path, len);
                    out.push(text);
                }
                // Soubor může být právě zamčený jiným PC; zkusí se příště.
                Err(_) => continue,
            }
        }
    }
    Ok(out)
}

/// Připíše text na konec deníku jedním zápisem. Pokud předchozí zápis skončil uprostřed řádku
/// (výpadek sítě), začne novým řádkem, aby se nové události nepřilepily k rozbitému řádku.
pub(crate) fn append_journal(base: &Path, user_dir: &str, file: &str, text: &str) -> Result<(), String> {
    let dir = base.join(safe_name(user_dir)?);
    if !file.ends_with(".jsonl") {
        return Err(format!("Neplatný soubor: {file}"));
    }
    let path = dir.join(safe_name(file)?);
    fs::create_dir_all(&dir).map_err(|e| err("Nelze vytvořit", &dir, e))?;
    let mut f = OpenOptions::new()
        .create(true)
        .read(true)
        .append(true)
        .open(&path)
        .map_err(|e| err("Nelze otevřít", &path, e))?;
    let len = f.metadata().map(|m| m.len()).unwrap_or(0);
    let mut buf = String::with_capacity(text.len() + 1);
    if len > 0 {
        let mut last = [0u8; 1];
        if f.seek(SeekFrom::End(-1)).is_ok() && f.read_exact(&mut last).is_ok() && last[0] != b'\n' {
            buf.push('\n');
        }
    }
    buf.push_str(text);
    if !buf.ends_with('\n') {
        buf.push('\n');
    }
    f.write_all(buf.as_bytes()).map_err(|e| err("Nelze zapsat", &path, e))?;
    f.sync_all().map_err(|e| err("Nelze uložit", &path, e))?;
    Ok(())
}

#[tauri::command]
fn journal_read(base: String, full: bool, cache: tauri::State<'_, ReadCache>) -> Result<Vec<String>, String> {
    read_journals(Path::new(&base), &cache, full)
}

#[tauri::command]
fn journal_append(base: String, user_dir: String, file: String, text: String) -> Result<(), String> {
    append_journal(Path::new(&base), &user_dir, &file, &text)
}

/// Výchozí složka dat: aplikace běží z `...\CRM\App`, data jsou vedle v `...\CRM\_data`.
#[tauri::command]
fn default_data_dir() -> String {
    data_dir_default()
}

pub(crate) fn data_dir_default() -> String {
    std::env::current_exe()
        .ok()
        .and_then(|exe| {
            let app_dir = exe.parent()?;
            let name = app_dir.file_name()?.to_string_lossy().to_lowercase();
            if name == "app" { Some(app_dir.parent()?.join("_data")) } else { None }
        })
        .map(|p| p.to_string_lossy().into_owned())
        .unwrap_or_else(|| r"O:\CRM\_data".to_string())
}

/// Jméno přihlášeného uživatele Windows, jako návrh při prvním spuštění.
/// Cesta k aplikaci, pro nastavení konektoru v Claude Desktop.
#[tauri::command]
fn exe_path() -> String {
    std::env::current_exe().map(|p| p.to_string_lossy().into_owned()).unwrap_or_default()
}

#[tauri::command]
fn os_user() -> String {
    std::env::var("USERNAME").or_else(|_| std::env::var("USER")).unwrap_or_default()
}

/// Uloží termín jako .ics do dočasné složky a otevře ho výchozím kalendářem (Outlook).
#[tauri::command]
fn open_ics(file: String, content: String) -> Result<(), String> {
    let dir = std::env::temp_dir().join("ak-leady");
    fs::create_dir_all(&dir).map_err(|e| err("Nelze vytvořit", &dir, e))?;
    if !file.ends_with(".ics") {
        return Err(format!("Neplatný soubor: {file}"));
    }
    let path = dir.join(safe_name(&file)?);
    fs::write(&path, content).map_err(|e| err("Nelze zapsat", &path, e))?;
    tauri_plugin_opener::open_path(&path, None::<&str>).map_err(|e| e.to_string())
}

/// Jednou denně záloha deníků do `Zalohy\<datum>` vedle složky dat. Vrací datum poslední zálohy.
#[tauri::command]
fn backup_daily(base: String, today: String) -> Result<String, String> {
    files::backup_daily(Path::new(&base), &today)
}

/// Otevře (a případně založí) složku leadu v `Leady` vedle složky dat.
#[tauri::command]
fn open_lead_folder(base: String, id: String, label: String) -> Result<(), String> {
    let path = files::lead_folder(Path::new(&base), &id, &label)?;
    tauri_plugin_opener::open_path(&path, None::<&str>).map_err(|e| e.to_string())
}

/// Uloží email uživatele pro ranní upozornění.
#[tauri::command]
fn profile_write(base: String, user_dir: String, profile: notify::Profile) -> Result<(), String> {
    notify::write_profile(Path::new(&base), &user_dir, &profile)
}

#[tauri::command]
fn profiles_read(base: String) -> Vec<notify::Profile> {
    notify::read_profiles(Path::new(&base))
}

/// Zabere dnešní rozesílku upozornění (jen jeden počítač za den).
#[tauri::command]
fn notify_claim(base: String, today: String) -> Result<bool, String> {
    notify::claim_day(Path::new(&base), &today)
}

/// Pošle email přes SMTP schránku kanceláře.
#[tauri::command]
async fn smtp_send(config: notify::SmtpConfig, to: String, subject: String, body: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || notify::send(&config, &to, &subject, &body)).await.map_err(|e| e.to_string())?
}

/// Proč se telefon nepřipojí: adresy PC, typ sítě a pravidla firewallu (jen Windows).
#[tauri::command]
async fn bridge_diagnose() -> Result<netcheck::Diagnosis, String> {
    tauri::async_runtime::spawn_blocking(netcheck::diagnose).await.map_err(|e| e.to_string())?
}

/// Povolí port mostu ve firewallu Windows (Windows se zeptá na souhlas správce).
#[tauri::command]
async fn bridge_allow_firewall(port: u16) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || netcheck::allow(port)).await.map_err(|e| e.to_string())?
}

/// Otevře odkaz v prohlížeči (jen https).
#[tauri::command]
fn open_url(url: String) -> Result<(), String> {
    // https pro AI a weby, mailto pro nový email ve výchozím poštovním programu (Outlook).
    if !url.starts_with("https://") && !url.starts_with("mailto:") {
        return Err("Povolené jsou jen odkazy https a mailto".into());
    }
    tauri_plugin_opener::open_url(url, None::<&str>).map_err(|e| e.to_string())
}

#[derive(serde::Serialize)]
struct HttpResponse {
    status: u16,
    body: String,
}

/// HTTPS požadavek (ARES). Jde přes desktopovou část, aby nevadila omezení prohlížeče (CORS).
#[tauri::command]
async fn http_request(
    method: String,
    url: String,
    headers: Vec<(String, String)>,
    body: Option<String>,
) -> Result<HttpResponse, String> {
    if !url.starts_with("https://") {
        return Err("Povolené jsou jen adresy https".into());
    }
    let method = match method.as_str() {
        "GET" => reqwest::Method::GET,
        "POST" => reqwest::Method::POST,
        _ => return Err(format!("Nepodporovaná metoda {method}")),
    };
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(240))
        .user_agent("ak-leady")
        .build()
        .map_err(|e| e.to_string())?;
    let mut req = client.request(method, &url);
    for (k, v) in headers {
        req = req.header(k, v);
    }
    if let Some(b) = body {
        req = req.body(b);
    }
    let res = req.send().await.map_err(|e| format!("Spojení selhalo: {e}"))?;
    let status = res.status().as_u16();
    let body = res.text().await.map_err(|e| e.to_string())?;
    Ok(HttpResponse { status, body })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(ReadCache::default())
        .manage(bridge::Bridge::default())
        .invoke_handler(tauri::generate_handler![
            journal_read,
            journal_append,
            default_data_dir,
            os_user,
            open_ics,
            open_url,
            http_request,
            exe_path,
            backup_daily,
            open_lead_folder,
            profile_write,
            profiles_read,
            notify_claim,
            smtp_send,
            bridge_diagnose,
            bridge_allow_firewall,
            bridge::bridge_start,
            bridge::bridge_stop
        ])
        .run(tauri::generate_context!())
        .expect("Aplikaci se nepodařilo spustit");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn append_and_read() {
        let tmp = tempfile::tempdir().unwrap();
        let cache = ReadCache::default();
        append_journal(tmp.path(), "eva", "2026-12.jsonl", "{\"a\":1}\n").unwrap();
        append_journal(tmp.path(), "petr", "2026-12.jsonl", "{\"b\":1}\n").unwrap();
        assert_eq!(read_journals(tmp.path(), &cache, false).unwrap().len(), 2);
        // Nic se nezměnilo: nic se nečte.
        assert!(read_journals(tmp.path(), &cache, false).unwrap().is_empty());
        append_journal(tmp.path(), "eva", "2026-12.jsonl", "{\"c\":1}\n").unwrap();
        let changed = read_journals(tmp.path(), &cache, false).unwrap();
        assert_eq!(changed, vec!["{\"a\":1}\n{\"c\":1}\n".to_string()]);
    }

    #[test]
    fn repairs_broken_line() {
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path().join("eva");
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("2026-12.jsonl"), "{\"a\":1}\n{\"rozbit").unwrap();
        append_journal(tmp.path(), "eva", "2026-12.jsonl", "{\"b\":1}\n").unwrap();
        let text = fs::read_to_string(dir.join("2026-12.jsonl")).unwrap();
        assert_eq!(text, "{\"a\":1}\n{\"rozbit\n{\"b\":1}\n");
    }

    #[test]
    fn rejects_paths() {
        let tmp = tempfile::tempdir().unwrap();
        assert!(append_journal(tmp.path(), "..", "2026-12.jsonl", "x").is_err());
        assert!(append_journal(tmp.path(), "eva", "../x.jsonl", "x").is_err());
        assert!(append_journal(tmp.path(), "eva", "x.txt", "x").is_err());
        assert!(read_journals(&tmp.path().join("nic"), &ReadCache::default(), false).is_err());
    }
}
