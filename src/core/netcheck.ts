/** Proč se telefon nepřipojí k mostu: vyhodnocení kontroly sítě a firewallu z Windows. */

export interface NetIface {
  ip: string
  alias: string
}

export interface NetDiagnosis {
  /** false mimo Windows (kontrola se neprovádí). */
  windows: boolean
  ips: NetIface[]
  profiles: { alias: string; category: string }[]
  /** Existuje pravidlo „AK Leady most“. */
  rule: boolean
  /** Počet blokujících pravidel pro AK Leady.exe. */
  blocked: number
}

export interface NetAddress extends NetIface {
  url: string
  virtual: boolean
  current: boolean
}

export interface NetAssessment {
  firewallOk: boolean
  /** Windows aplikaci výslovně blokuje (zavřený nebo zamítnutý dotaz firewallu). */
  blocked: boolean
  /** Sítě nastavené jako veřejné (bez našeho pravidla tam Windows nic nepustí). */
  publicNets: string[]
  addresses: NetAddress[]
  /** Adresa v odkazu není mezi adresami počítače. */
  currentMissing: boolean
  /** Odkaz vede na virtuální adaptér (VPN, WSL…), ale počítač má i adresu ve Wi-Fi/Ethernetu. */
  better?: NetAddress
}

const VIRTUAL = /vEthernet|WSL|Hyper-V|VirtualBox|VMware|Docker|Tailscale|ZeroTier|VPN|TAP-|WireGuard|Loopback|Bluetooth|Npcap/i
const PRIVATE = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/

export const isVirtual = (alias: string) => VIRTUAL.test(alias)

function hostOf(url: string): string {
  try {
    return new URL(url).hostname
  } catch {
    return ''
  }
}

export function assessNetwork(d: NetDiagnosis, url: string, port: number): NetAssessment {
  const host = hostOf(url)
  const rank = (a: NetAddress) => (a.virtual ? 2 : 0) + (PRIVATE.test(a.ip) ? 0 : 1)
  const addresses = d.ips
    .map((i) => ({ ...i, url: `http://${i.ip}:${port}`, virtual: isVirtual(i.alias), current: i.ip === host }))
    .sort((a, b) => rank(a) - rank(b))
  const current = addresses.find((a) => a.current)
  const best = addresses[0]
  return {
    better: current && best && rank(best) < rank(current) ? best : undefined,
    firewallOk: d.rule && d.blocked === 0,
    blocked: d.blocked > 0,
    publicNets: d.profiles.filter((p) => p.category === 'Public').map((p) => p.alias),
    addresses,
    currentMissing: !!host && addresses.length > 0 && !addresses.some((a) => a.current),
  }
}
