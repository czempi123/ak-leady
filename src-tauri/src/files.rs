//! Soubory na O disku vedle dat: denní zálohy deníků (`O:\CRM\Zalohy\RRRR-MM-DD`)
//! a složky leadů (`O:\CRM\Leady\<Firma – Jméno> (<id>)`).

use std::fs;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use unicode_normalization::UnicodeNormalization;

/// Kolik denních záloh nechat. Starší se mažou.
const KEEP_BACKUPS: usize = 60;

/// Kořen CRM (rodič složky dat): `O:\CRM\_data` → `O:\CRM`.
fn root(base: &Path) -> Result<&Path, String> {
    base.parent().filter(|p| !p.as_os_str().is_empty()).ok_or_else(|| format!("Složka dat {} nemá nadřazenou složku", base.display()))
}

fn is_date(s: &str) -> bool {
    let b = s.as_bytes();
    b.len() == 10 && b[4] == b'-' && b[7] == b'-' && b.iter().enumerate().all(|(i, c)| i == 4 || i == 7 || c.is_ascii_digit())
}

fn copy_dir(from: &Path, to: &Path) -> std::io::Result<u64> {
    fs::create_dir_all(to)?;
    let mut n = 0;
    for e in fs::read_dir(from)? {
        let e = e?;
        let t = e.file_type()?;
        if t.is_dir() {
            n += copy_dir(&e.path(), &to.join(e.file_name()))?;
        } else if t.is_file() {
            fs::copy(e.path(), to.join(e.file_name()))?;
            n += 1;
        }
    }
    Ok(n)
}

/// Jednou denně zkopíruje deníky do `Zalohy\<dnes>`. Zálohu udělá první počítač, který
/// ten den aplikaci spustí (složka se zakládá atomicky, takže dva počítače se nepoperou).
/// Vrací datum nejnovější zálohy.
pub(crate) fn backup_daily(base: &Path, today: &str) -> Result<String, String> {
    if !is_date(today) {
        return Err(format!("Neplatné datum {today}"));
    }
    let dir = root(base)?.join("Zalohy");
    fs::create_dir_all(&dir).map_err(|e| format!("Nelze vytvořit {}: {e}", dir.display()))?;
    let target = dir.join(today);
    match fs::create_dir(&target) {
        Ok(()) => {
            let tmp = target.join("_data");
            if let Err(e) = copy_dir(base, &tmp) {
                // Nedokončenou zálohu označíme, aby ji šlo poznat; zítra se zkusí znovu.
                let _ = fs::write(target.join("NEDOKONCENO.txt"), e.to_string());
                return Err(format!("Záloha se nepovedla: {e}"));
            }
            let _ = fs::write(target.join("hotovo.txt"), "");
        }
        Err(e) if e.kind() == ErrorKind::AlreadyExists => {}
        Err(e) => return Err(format!("Nelze vytvořit {}: {e}", target.display())),
    }
    prune(&dir);
    latest(&dir).ok_or_else(|| "Žádná záloha".to_string())
}

fn backups(dir: &Path) -> Vec<String> {
    let mut v: Vec<String> = fs::read_dir(dir)
        .map(|r| r.flatten().filter(|e| e.path().is_dir()).map(|e| e.file_name().to_string_lossy().into_owned()).filter(|n| is_date(n)).collect())
        .unwrap_or_default();
    v.sort();
    v
}

fn latest(dir: &Path) -> Option<String> {
    backups(dir).into_iter().rev().find(|d| dir.join(d).join("hotovo.txt").exists())
}

/// Smaže zálohy starší než posledních KEEP_BACKUPS dní (jen složky s datem v názvu).
fn prune(dir: &Path) {
    let all = backups(dir);
    if all.len() > KEEP_BACKUPS {
        for d in &all[..all.len() - KEEP_BACKUPS] {
            let _ = fs::remove_dir_all(dir.join(d));
        }
    }
}

/// Bezpečný název složky pro Windows: bez zakázaných znaků, bez teček a mezer na konci.
pub(crate) fn folder_label(label: &str) -> String {
    let s: String = label
        .nfc()
        .map(|c| if matches!(c, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*') || c.is_control() { ' ' } else { c })
        .collect();
    let s = s.split_whitespace().collect::<Vec<_>>().join(" ");
    let s: String = s.chars().take(80).collect();
    let s = s.trim_end_matches(['.', ' ']).to_string();
    if s.is_empty() { "Lead".into() } else { s }
}

/// Najde složku leadu podle id (i po přejmenování firmy), jinak ji založí. Vrací cestu.
pub(crate) fn lead_folder(base: &Path, id: &str, label: &str) -> Result<PathBuf, String> {
    let short: String = id.chars().filter(|c| c.is_ascii_alphanumeric()).take(8).collect();
    if short.len() < 6 {
        return Err("Neplatné id leadu".into());
    }
    let dir = root(base)?.join("Leady");
    fs::create_dir_all(&dir).map_err(|e| format!("Nelze vytvořit {}: {e}", dir.display()))?;
    let suffix = format!("({short})");
    if let Ok(r) = fs::read_dir(&dir) {
        for e in r.flatten() {
            if e.path().is_dir() && e.file_name().to_string_lossy().ends_with(&suffix) {
                return Ok(e.path());
            }
        }
    }
    let path = dir.join(format!("{} {suffix}", folder_label(label)));
    fs::create_dir_all(&path).map_err(|e| format!("Nelze vytvořit {}: {e}", path.display()))?;
    Ok(path)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn backup_once_per_day_and_prune() {
        let tmp = tempfile::tempdir().unwrap();
        let base = tmp.path().join("_data");
        crate::append_journal(&base, "eva", "2026-12.jsonl", "{\"a\":1}\n").unwrap();
        assert_eq!(backup_daily(&base, "2026-12-02").unwrap(), "2026-12-02");
        let copied = tmp.path().join("Zalohy/2026-12-02/_data/eva/2026-12.jsonl");
        assert_eq!(fs::read_to_string(&copied).unwrap(), "{\"a\":1}\n");
        // Druhé spuštění téhož dne zálohu nepřepíše.
        crate::append_journal(&base, "eva", "2026-12.jsonl", "{\"b\":1}\n").unwrap();
        backup_daily(&base, "2026-12-02").unwrap();
        assert_eq!(fs::read_to_string(&copied).unwrap(), "{\"a\":1}\n");
        for d in 0..KEEP_BACKUPS + 2 {
            let dir = tmp.path().join(format!("Zalohy/2025-{:02}-{:02}", 1 + d / 28, 1 + d % 28));
            fs::create_dir_all(&dir).unwrap();
            fs::write(dir.join("hotovo.txt"), "").unwrap();
        }
        fs::create_dir_all(tmp.path().join("Zalohy/neco-jineho")).unwrap();
        backup_daily(&base, "2026-12-03").unwrap();
        assert_eq!(backups(&tmp.path().join("Zalohy")).len(), KEEP_BACKUPS);
        assert!(!tmp.path().join("Zalohy/2025-01-01").exists());
        assert!(tmp.path().join("Zalohy/neco-jineho").exists());
        assert!(tmp.path().join("Zalohy/2026-12-03/hotovo.txt").exists());
        assert!(backup_daily(&base, "../x").is_err());
    }

    #[test]
    fn lead_folder_is_stable() {
        let tmp = tempfile::tempdir().unwrap();
        let base = tmp.path().join("_data");
        let a = lead_folder(&base, "b92986bc-544b-4bb6", "Beskyd Steel s.r.o. – Ing. Petra Nováková").unwrap();
        assert_eq!(a.file_name().unwrap().to_string_lossy(), "Beskyd Steel s.r.o. – Ing. Petra Nováková (b92986bc)");
        let b = lead_folder(&base, "b92986bc-544b-4bb6", "Nový název").unwrap();
        assert_eq!(a, b);
        assert_eq!(folder_label("A/B: \"C\"?. "), "A B C");
        assert!(lead_folder(&base, "..", "x").is_err());
    }
}
