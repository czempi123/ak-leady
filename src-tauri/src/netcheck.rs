//! Proč se telefon nepřipojí k mostu: adresy tohoto PC, typ sítě (veřejná/soukromá)
//! a pravidla brány Windows Firewall. Opravu (povolení portu) spouští uživatel tlačítkem,
//! Windows se zeptá na oprávnění správce.

#![cfg_attr(not(windows), allow(dead_code))]
use serde::Serialize;
use serde_json::Value;

#[derive(Serialize, Default, Debug, PartialEq)]
pub struct Iface {
    pub ip: String,
    pub alias: String,
}

#[derive(Serialize, Default, Debug, PartialEq)]
pub struct Profile {
    pub alias: String,
    /// Public, Private nebo DomainAuthenticated.
    pub category: String,
}

#[derive(Serialize, Default, Debug, PartialEq)]
pub struct Diagnosis {
    /// Podporuje se jen na Windows; jinde je prázdné.
    pub windows: bool,
    pub ips: Vec<Iface>,
    pub profiles: Vec<Profile>,
    /// Existuje naše pravidlo „AK Leady most“.
    pub rule: bool,
    /// Počet blokujících pravidel pro AK Leady.exe (vznikají zavřením dotazu firewallu).
    pub blocked: u32,
}

pub const RULE: &str = "AK Leady most";

/// Skript pro diagnostiku (bez oprávnění správce). Výstup je JSON.
pub fn diagnose_script() -> String {
    format!(
        r#"$ErrorActionPreference='SilentlyContinue'
$ips = @(Get-NetIPAddress -AddressFamily IPv4 | Where-Object {{ $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' }} | ForEach-Object {{ [pscustomobject]@{{ ip=$_.IPAddress; alias=$_.InterfaceAlias }} }})
$prof = @(Get-NetConnectionProfile | ForEach-Object {{ [pscustomobject]@{{ alias=$_.InterfaceAlias; category=[string]$_.NetworkCategory }} }})
$rule = [bool](Get-NetFirewallRule -DisplayName '{RULE}')
$blocked = @(Get-NetFirewallApplicationFilter | Where-Object {{ $_.Program -like '*AK Leady.exe' }} | Get-NetFirewallRule | Where-Object {{ $_.Action -eq 'Block' -and $_.Enabled -eq 'True' -and $_.Direction -eq 'Inbound' }}).Count
[pscustomobject]@{{ ips=$ips; profiles=$prof; rule=$rule; blocked=$blocked }} | ConvertTo-Json -Depth 4 -Compress"#
    )
}

/// Skript pro opravu (běží jako správce): odstraní blokování AK Leady a povolí port jen z místních sítí.
pub fn allow_script(port: u16) -> String {
    format!(
        r#"$ErrorActionPreference='SilentlyContinue'
Get-NetFirewallApplicationFilter | Where-Object {{ $_.Program -like '*AK Leady.exe' }} | Get-NetFirewallRule | Where-Object {{ $_.Action -eq 'Block' -and $_.Direction -eq 'Inbound' }} | Remove-NetFirewallRule
Remove-NetFirewallRule -DisplayName '{RULE}'
$ErrorActionPreference='Stop'
New-NetFirewallRule -DisplayName '{RULE}' -Description 'Webová verze AK Leady pro telefony v síti kanceláře' -Direction Inbound -Action Allow -Protocol TCP -LocalPort {port} -RemoteAddress 10.0.0.0/8,172.16.0.0/12,192.168.0.0/16 -Profile Any | Out-Null"#
    )
}

/// Pole z JSON: PowerShell dává u jednoho prvku někdy objekt místo pole.
fn list(v: &Value) -> Vec<&Value> {
    match v {
        Value::Array(a) => a.iter().collect(),
        Value::Null => vec![],
        o => vec![o],
    }
}

pub fn parse_diagnosis(json: &str) -> Result<Diagnosis, String> {
    let v: Value = serde_json::from_str(json.trim()).map_err(|e| format!("Nečekaný výstup kontroly: {e}"))?;
    let s = |x: &Value, k: &str| x.get(k).and_then(Value::as_str).unwrap_or("").to_string();
    Ok(Diagnosis {
        windows: true,
        ips: list(&v["ips"]).into_iter().map(|x| Iface { ip: s(x, "ip"), alias: s(x, "alias") }).filter(|i| !i.ip.is_empty()).collect(),
        profiles: list(&v["profiles"]).into_iter().map(|x| Profile { alias: s(x, "alias"), category: s(x, "category") }).collect(),
        rule: v["rule"].as_bool().unwrap_or(false),
        blocked: v["blocked"].as_u64().unwrap_or(0) as u32,
    })
}

/// PowerShell -EncodedCommand: UTF-16LE v base64 (bez problémů s uvozovkami).
pub fn encode_command(script: &str) -> String {
    const T: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let bytes: Vec<u8> = script.encode_utf16().flat_map(|u| u.to_le_bytes()).collect();
    let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for c in bytes.chunks(3) {
        let n = (c[0] as u32) << 16 | (*c.get(1).unwrap_or(&0) as u32) << 8 | *c.get(2).unwrap_or(&0) as u32;
        out.push(T[(n >> 18) as usize & 63] as char);
        out.push(T[(n >> 12) as usize & 63] as char);
        out.push(if c.len() > 1 { T[(n >> 6) as usize & 63] as char } else { '=' });
        out.push(if c.len() > 2 { T[n as usize & 63] as char } else { '=' });
    }
    out
}

#[cfg(windows)]
fn powershell(args: &[&str]) -> Result<std::process::Output, String> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    std::process::Command::new("powershell.exe")
        .args(["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass"])
        .args(args)
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("PowerShell nejde spustit: {e}"))
}

#[cfg(windows)]
pub fn diagnose() -> Result<Diagnosis, String> {
    let out = powershell(&["-EncodedCommand", &encode_command(&diagnose_script())])?;
    parse_diagnosis(&String::from_utf8_lossy(&out.stdout))
}

#[cfg(not(windows))]
pub fn diagnose() -> Result<Diagnosis, String> {
    Ok(Diagnosis::default())
}

#[cfg(windows)]
pub fn allow(port: u16) -> Result<(), String> {
    let inner = encode_command(&allow_script(port));
    let outer = format!(
        "try {{ $p = Start-Process powershell.exe -Verb RunAs -Wait -PassThru -WindowStyle Hidden -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-EncodedCommand','{inner}'; exit $p.ExitCode }} catch {{ exit 5 }}"
    );
    let out = powershell(&["-EncodedCommand", &encode_command(&outer)])?;
    match out.status.code() {
        Some(0) => Ok(()),
        Some(5) => Err("Povolení zrušeno. Windows potřebuje souhlas správce počítače.".into()),
        c => Err(format!("Nastavení firewallu se nepovedlo (kód {c:?}).")),
    }
}

#[cfg(not(windows))]
pub fn allow(_port: u16) -> Result<(), String> {
    Err("Funguje jen na Windows.".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_powershell_output() {
        let d = parse_diagnosis(r#"{"ips":[{"ip":"192.168.1.20","alias":"Ethernet"},{"ip":"172.20.0.1","alias":"vEthernet (WSL)"}],"profiles":{"alias":"Ethernet","category":"Public"},"rule":false,"blocked":2}"#).unwrap();
        assert_eq!(d.ips.len(), 2);
        assert_eq!(d.profiles, vec![Profile { alias: "Ethernet".into(), category: "Public".into() }]);
        assert!(!d.rule);
        assert_eq!(d.blocked, 2);
        assert!(parse_diagnosis("").is_err());
    }

    #[test]
    fn encodes_for_powershell() {
        // "ab" v UTF-16LE = 61 00 62 00
        assert_eq!(encode_command("ab"), "YQBiAA==");
        assert_eq!(encode_command("Ř"), "WAE=");
        assert!(allow_script(8787).contains("-LocalPort 8787"));
    }
}
