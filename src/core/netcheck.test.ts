import { describe, expect, it } from 'vitest'
import { assessNetwork, type NetDiagnosis } from './netcheck'

const d: NetDiagnosis = {
  windows: true,
  ips: [
    { ip: '172.20.0.1', alias: 'vEthernet (WSL)' },
    { ip: '192.168.1.20', alias: 'Wi-Fi' },
  ],
  profiles: [{ alias: 'Wi-Fi', category: 'Public' }],
  rule: false,
  blocked: 2,
}

describe('kontrola mostu', () => {
  it('pozná blokování, veřejnou síť a seřadí adresy', () => {
    const a = assessNetwork(d, 'http://172.20.0.1:8787', 8787)
    expect(a.firewallOk).toBe(false)
    expect(a.blocked).toBe(true)
    expect(a.publicNets).toEqual(['Wi-Fi'])
    expect(a.addresses.map((x) => [x.ip, x.virtual, x.current])).toEqual([
      ['192.168.1.20', false, false],
      ['172.20.0.1', true, true],
    ])
    expect(a.addresses[0].url).toBe('http://192.168.1.20:8787')
    expect(a.currentMissing).toBe(false)
    expect(a.better?.ip).toBe('192.168.1.20')
    expect(assessNetwork(d, 'http://192.168.1.20:8787', 8787).better).toBeUndefined()
  })

  it('povolené pravidlo a adresa mimo počítač', () => {
    const a = assessNetwork({ ...d, rule: true, blocked: 0 }, 'http://10.0.0.5:8787', 8787)
    expect(a.firewallOk).toBe(true)
    expect(a.currentMissing).toBe(true)
  })
})
