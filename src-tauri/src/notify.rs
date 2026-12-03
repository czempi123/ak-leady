//! Ranní upozornění emailem přes SMTP schránku kanceláře.
//! Kdo chce upozornění, má v `_data\<uzivatel>\profil.json` svůj email.
//! Posílá jen počítač, který to má zapnuté v Nastavení; za den jen jednou pro celou kancelář.

use lettre::message::{Mailbox, header::ContentType};
use lettre::transport::smtp::authentication::Credentials;
use lettre::transport::smtp::client::{Tls, TlsParameters};
use lettre::{Message, SmtpTransport, Transport};
use serde::{Deserialize, Serialize};
use std::fs::{self, OpenOptions};
use std::io::ErrorKind;
use std::path::Path;
use std::time::Duration;

#[derive(Deserialize, Clone)]
pub struct SmtpConfig {
    pub host: String,
    pub port: u16,
    /// "starttls" (port 587), "tls" (port 465) nebo "none" (jen pro test v místní síti).
    pub security: String,
    pub user: String,
    pub pass: String,
    pub from: String,
}

#[derive(Serialize, Deserialize, Default, Clone, PartialEq, Debug)]
pub struct Profile {
    pub name: String,
    pub email: String,
    pub notify: bool,
}

fn valid_email(s: &str) -> bool {
    let s = s.trim();
    s.len() <= 254 && s.contains('@') && !s.contains(char::is_whitespace) && s.parse::<Mailbox>().is_ok()
}

/// Uloží profil uživatele (email pro upozornění) do jeho složky dat.
pub(crate) fn write_profile(base: &Path, user_dir: &str, p: &Profile) -> Result<(), String> {
    if !p.email.trim().is_empty() && !valid_email(&p.email) {
        return Err(format!("Neplatný email: {}", p.email));
    }
    crate::safe_name(user_dir)?;
    let dir = base.join(user_dir);
    fs::create_dir_all(&dir).map_err(|e| format!("Nelze vytvořit {}: {e}", dir.display()))?;
    let json = serde_json::to_string_pretty(p).map_err(|e| e.to_string())?;
    fs::write(dir.join("profil.json"), json).map_err(|e| format!("Nelze zapsat profil: {e}"))
}

/// Profily všech uživatelů (kdo nemá profil, chybí).
pub(crate) fn read_profiles(base: &Path) -> Vec<Profile> {
    let Ok(entries) = fs::read_dir(base) else { return vec![] };
    let mut out: Vec<Profile> = entries
        .flatten()
        .filter_map(|e| fs::read_to_string(e.path().join("profil.json")).ok())
        .filter_map(|t| serde_json::from_str::<Profile>(&t).ok())
        .collect();
    out.sort_by(|a, b| a.name.cmp(&b.name));
    out
}

/// Zabere si dnešní rozesílku pro celou kancelář. Vrací false, když už ji dnes někdo poslal.
pub(crate) fn claim_day(base: &Path, today: &str) -> Result<bool, String> {
    if today.len() != 10 || !today.chars().all(|c| c.is_ascii_digit() || c == '-') {
        return Err(format!("Neplatné datum {today}"));
    }
    let dir = base.parent().ok_or("Složka dat nemá nadřazenou složku")?.join("Upozorneni");
    fs::create_dir_all(&dir).map_err(|e| format!("Nelze vytvořit {}: {e}", dir.display()))?;
    match OpenOptions::new().write(true).create_new(true).open(dir.join(format!("{today}.txt"))) {
        Ok(_) => Ok(true),
        Err(e) if e.kind() == ErrorKind::AlreadyExists => Ok(false),
        Err(e) => Err(e.to_string()),
    }
}

fn transport(c: &SmtpConfig) -> Result<SmtpTransport, String> {
    let host = c.host.trim();
    if host.is_empty() {
        return Err("Chybí SMTP server".into());
    }
    let tls = || TlsParameters::new(host.to_string()).map_err(|e| e.to_string());
    let builder = match c.security.as_str() {
        "tls" => SmtpTransport::builder_dangerous(host).tls(Tls::Wrapper(tls()?)),
        "none" => SmtpTransport::builder_dangerous(host),
        _ => SmtpTransport::builder_dangerous(host).tls(Tls::Required(tls()?)),
    };
    let builder = builder.port(c.port).timeout(Some(Duration::from_secs(20)));
    let builder = if c.user.trim().is_empty() { builder } else { builder.credentials(Credentials::new(c.user.trim().to_string(), c.pass.clone())) };
    Ok(builder.build())
}

/// Pošle jeden textový email.
pub(crate) fn send(c: &SmtpConfig, to: &str, subject: &str, body: &str) -> Result<(), String> {
    let from: Mailbox = c.from.trim().parse().map_err(|_| format!("Neplatný odesílatel: {}", c.from))?;
    let to: Mailbox = to.trim().parse().map_err(|_| format!("Neplatný příjemce: {to}"))?;
    let msg = Message::builder()
        .from(from)
        .to(to)
        .subject(subject)
        .header(ContentType::TEXT_PLAIN)
        .body(body.to_string())
        .map_err(|e| e.to_string())?;
    transport(c)?.send(&msg).map(|_| ()).map_err(|e| format!("Odeslání selhalo: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn profiles_and_daily_claim() {
        let tmp = tempfile::tempdir().unwrap();
        let base = tmp.path().join("_data");
        let p = Profile { name: "Eva Malá".into(), email: "eva@aktrinec.example".into(), notify: true };
        write_profile(&base, "eva_mala", &p).unwrap();
        write_profile(&base, "petr", &Profile { name: "Petr".into(), email: String::new(), notify: false }).unwrap();
        assert!(write_profile(&base, "x", &Profile { email: "nesmysl".into(), ..p.clone() }).is_err());
        assert!(write_profile(&base, "..", &p).is_err());
        assert_eq!(read_profiles(&base), vec![p, Profile { name: "Petr".into(), email: String::new(), notify: false }]);
        assert!(claim_day(&base, "2026-12-03").unwrap());
        assert!(!claim_day(&base, "2026-12-03").unwrap());
        assert!(claim_day(&base, "../../x").is_err());
    }

    #[test]
    #[ignore = "potřebuje testovací SMTP server na 127.0.0.1:2525"]
    fn sends_to_local_server() {
        let c = SmtpConfig { host: "127.0.0.1".into(), port: 2525, security: "none".into(), user: String::new(), pass: String::new(), from: "AK Leady <crm@aktrinec.example>".into() };
        send(&c, "eva@aktrinec.example", "Úkoly na dnešek: 2", "Dobrý den,\nPo termínu: 1").unwrap();
    }

    #[test]
    fn bad_config_fails_cleanly() {
        let c = SmtpConfig { host: String::new(), port: 587, security: "starttls".into(), user: String::new(), pass: String::new(), from: "crm@aktrinec.example".into() };
        assert!(send(&c, "eva@aktrinec.example", "x", "y").unwrap_err().contains("SMTP server"));
        let c = SmtpConfig { host: "smtp.example".into(), from: "nesmysl".into(), ..c };
        assert!(send(&c, "eva@aktrinec.example", "x", "y").unwrap_err().contains("odesílatel"));
    }
}
