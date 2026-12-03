//! Most do sítě kanceláře: aplikace na tomto PC zpřístupní webovou verzi pro mobily
//! na Wi-Fi kanceláře. Mobil čte deníky a zapisuje do deníku svého uživatele na O disku,
//! stejně jako desktopová aplikace. Přístup chrání PIN. Jen HTTP v místní síti, ne z internetu.

use serde_json::{Value, json};
use std::io::Read;
use std::net::UdpSocket;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Runtime};

const MAX_BODY: u64 = 2 * 1024 * 1024;
const ARES: &str = "https://ares.gov.cz/";

#[derive(Default)]
pub struct Bridge(Mutex<Option<Arc<tiny_http::Server>>>);

/// Ochrana PINu proti zkoušení: po 10 chybách se na minutu zamkne.
pub(crate) struct Guard {
    fails: u32,
    locked_until: Option<Instant>,
}

pub(crate) struct Config {
    pub base: PathBuf,
    pub pin: String,
}

/// Adresa tohoto PC v místní síti (nic se neodesílá, jen se zjistí výchozí rozhraní).
fn lan_ip() -> Option<String> {
    // Rozhraní s výchozí cestou (Wi-Fi/Ethernet), ne VPN nebo virtuální adaptér.
    ["8.8.8.8:53", "10.255.255.255:1"].iter().find_map(|t| {
        let s = UdpSocket::bind("0.0.0.0:0").ok()?;
        s.connect(t).ok()?;
        let ip = s.local_addr().ok()?.ip();
        (!ip.is_unspecified() && !ip.is_loopback()).then(|| ip.to_string())
    })
}

fn header<'a>(req: &'a tiny_http::Request, name: &'static str) -> Option<&'a str> {
    req.headers().iter().find(|h| h.field.equiv(name)).map(|h| h.value.as_str())
}

fn respond_json(req: tiny_http::Request, status: u16, body: &Value) {
    let h = tiny_http::Header::from_bytes("Content-Type", "application/json; charset=utf-8").unwrap();
    let _ = req.respond(tiny_http::Response::from_string(body.to_string()).with_status_code(status).with_header(h).with_header(marker()));
}

fn marker() -> tiny_http::Header {
    tiny_http::Header::from_bytes("X-AK-Leady", "1").unwrap()
}

/// Obslouží jeden požadavek API. Vrací (stav, tělo).
pub(crate) fn api(cfg: &Config, method: &str, path: &str, pin: Option<&str>, body: &str, guard: &Mutex<Guard>) -> (u16, Value) {
    {
        let mut g = guard.lock().unwrap();
        if g.locked_until.is_some_and(|t| t > Instant::now()) {
            return (429, json!({"error": "Příliš mnoho chybných PINů, zkuste to za minutu."}));
        }
        if pin != Some(cfg.pin.as_str()) {
            g.fails += 1;
            if g.fails >= 10 {
                g.fails = 0;
                g.locked_until = Some(Instant::now() + Duration::from_secs(60));
            }
            return (401, json!({"error": "Neplatný PIN"}));
        }
        g.fails = 0;
    }
    match (method, path) {
        ("GET", "/api/ping") => (200, json!({"ok": true})),
        ("GET", "/api/journal") => match crate::read_journals(&cfg.base, &crate::ReadCache::default(), true) {
            Ok(texts) => (200, json!(texts)),
            Err(e) => (503, json!({"error": e})),
        },
        ("POST", "/api/append") => {
            let Ok(v) = serde_json::from_str::<Value>(body) else { return (400, json!({"error": "Neplatný požadavek"})) };
            let (dir, file, text) = (v["userDir"].as_str().unwrap_or(""), v["file"].as_str().unwrap_or(""), v["text"].as_str().unwrap_or(""));
            match crate::append_journal(&cfg.base, dir, file, text) {
                Ok(()) => (200, json!({"ok": true})),
                Err(e) => (400, json!({"error": e})),
            }
        }
        ("POST", "/api/ares") => {
            // Mobilní prohlížeč nesmí volat ARES napřímo (CORS), proto jde dotaz přes tento počítač. Jen na ARES.
            let Ok(v) = serde_json::from_str::<Value>(body) else { return (400, json!({"error": "Neplatný požadavek"})) };
            let url = v["url"].as_str().unwrap_or("").to_string();
            if !url.starts_with(ARES) {
                return (400, json!({"error": "Povolený je jen ARES"}));
            }
            let method = v["method"].as_str().unwrap_or("GET").to_string();
            let headers = v["headers"]
                .as_array()
                .map(|a| a.iter().filter_map(|h| Some((h[0].as_str()?.to_string(), h[1].as_str()?.to_string()))).collect())
                .unwrap_or_default();
            let body = v["body"].as_str().map(str::to_string);
            match tauri::async_runtime::block_on(crate::http_request(method, url, headers, body)) {
                Ok(r) => (200, json!(r)),
                Err(e) => (502, json!({"error": e})),
            }
        }
        _ => (404, json!({"error": "Nenalezeno"})),
    }
}

fn serve<R: Runtime>(app: AppHandle<R>, server: Arc<tiny_http::Server>, cfg: Config) {
    let guard = Mutex::new(Guard { fails: 0, locked_until: None });
    for mut req in server.incoming_requests() {
        let url = req.url().to_string();
        let path = url.split('?').next().unwrap_or("/").to_string();
        if path.starts_with("/api/") {
            let method = req.method().as_str().to_string();
            let pin = header(&req, "X-Pin").map(str::to_string);
            let mut body = String::new();
            let _ = req.as_reader().take(MAX_BODY).read_to_string(&mut body);
            let (status, value) = api(&cfg, &method, &path, pin.as_deref(), &body, &guard);
            respond_json(req, status, &value);
            continue;
        }
        // Webová verze: soubory zabudované v aplikaci, neznámé cesty vedou na index.html.
        let resolver = app.asset_resolver();
        let asset = resolver
            .get(path.trim_start_matches('/').to_string())
            .filter(|_| path != "/")
            .or_else(|| resolver.get("index.html".into()));
        match asset {
            Some(a) => {
                let ct = tiny_http::Header::from_bytes("Content-Type", a.mime_type.as_bytes()).unwrap();
                let cache = tiny_http::Header::from_bytes("Cache-Control", if path.starts_with("/assets/") { "max-age=31536000, immutable" } else { "no-cache" }).unwrap();
                let _ = req.respond(tiny_http::Response::from_data(a.bytes).with_header(ct).with_header(cache).with_header(marker()));
            }
            None => {
                let _ = req.respond(tiny_http::Response::from_string("Nenalezeno").with_status_code(404));
            }
        }
    }
}

/// Spustí most a vrátí adresu pro mobily.
#[tauri::command]
pub fn bridge_start<R: Runtime>(app: AppHandle<R>, state: tauri::State<'_, Bridge>, port: u16, pin: String, base: String) -> Result<String, String> {
    if pin.trim().chars().count() < 6 {
        return Err("PIN musí mít aspoň 6 znaků.".into());
    }
    let mut cur = state.0.lock().map_err(|_| "Interní chyba")?;
    if let Some(s) = cur.take() {
        s.unblock();
    }
    let server = Arc::new(tiny_http::Server::http(("0.0.0.0", port)).map_err(|e| format!("Port {port} nelze otevřít: {e}"))?);
    let cfg = Config { base: PathBuf::from(base), pin: pin.trim().to_string() };
    let s2 = server.clone();
    std::thread::spawn(move || serve(app, s2, cfg));
    *cur = Some(server);
    Ok(format!("http://{}:{port}", lan_ip().unwrap_or_else(|| "localhost".into())))
}

#[tauri::command]
pub fn bridge_stop(state: tauri::State<'_, Bridge>) {
    if let Ok(mut cur) = state.0.lock() {
        if let Some(s) = cur.take() {
            s.unblock();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn api_requires_pin_and_writes_journal() {
        let tmp = tempfile::tempdir().unwrap();
        let cfg = Config { base: tmp.path().to_path_buf(), pin: "123456".into() };
        let guard = Mutex::new(Guard { fails: 0, locked_until: None });
        assert_eq!(api(&cfg, "GET", "/api/ping", None, "", &guard).0, 401);
        assert_eq!(api(&cfg, "GET", "/api/ping", Some("123456"), "", &guard).0, 200);
        let body = json!({"userDir": "eva", "file": "2026-12.jsonl", "text": "{\"id\":\"a\"}\n"}).to_string();
        assert_eq!(api(&cfg, "POST", "/api/append", Some("123456"), &body, &guard).0, 200);
        let (st, v) = api(&cfg, "GET", "/api/journal", Some("123456"), "", &guard);
        assert_eq!(st, 200);
        assert_eq!(v, json!(["{\"id\":\"a\"}\n"]));
        let bad = json!({"userDir": "..", "file": "x.jsonl", "text": "x"}).to_string();
        assert_eq!(api(&cfg, "POST", "/api/append", Some("123456"), &bad, &guard).0, 400);
        let other = json!({"method": "GET", "url": "https://example.com/"}).to_string();
        assert_eq!(api(&cfg, "POST", "/api/ares", Some("123456"), &other, &guard).0, 400);
    }

    #[test]
    fn locks_after_many_wrong_pins() {
        let tmp = tempfile::tempdir().unwrap();
        let cfg = Config { base: tmp.path().to_path_buf(), pin: "123456".into() };
        let guard = Mutex::new(Guard { fails: 0, locked_until: None });
        for _ in 0..10 {
            api(&cfg, "GET", "/api/ping", Some("000000"), "", &guard);
        }
        assert_eq!(api(&cfg, "GET", "/api/ping", Some("123456"), "", &guard).0, 429);
    }
}
