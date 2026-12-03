import { useEffect, useState } from 'react'
import { assessNetwork, type NetDiagnosis } from '../core/netcheck'
import { allowBridgeFirewall, diagnoseBridge } from '../platform'

/** Kontrola, proč se telefon nepřipojí: firewall Windows, typ sítě a adresy počítače. */
export function BridgeHelp({ url, port, onPick }: { url: string; port: number; onPick: (url: string) => void }) {
  const [d, setD] = useState<NetDiagnosis | null>(null)
  const [busy, setBusy] = useState(false)
  const [open, setOpen] = useState(false)
  const [msg, setMsg] = useState('')

  const check = async () => {
    try {
      setD(await diagnoseBridge())
    } catch (e) {
      setMsg(String(e))
    }
  }

  useEffect(() => {
    void diagnoseBridge().then(setD, (e: unknown) => setMsg(String(e)))
  }, [])

  const a = d?.windows ? assessNetwork(d, url, port) : null

  const allow = async () => {
    setBusy(true)
    setMsg('')
    try {
      await allowBridgeFirewall(port)
      await check()
      setMsg('Firewall povolen. Zkuste adresu v telefonu znovu.')
    } catch (e) {
      setMsg(String(e))
    }
    setBusy(false)
  }

  const others = a?.addresses.filter((x) => x.url !== url) ?? []

  return (
    <div className="bridge-help">
      {a && !a.firewallOk && (
        <div className="warnbox">
          <b>Firewall Windows telefony nepustí.</b>{' '}
          {a.blocked ? 'Aplikace je v něm zablokovaná (nejspíš se zavřel dotaz Windows).' : `Port ${port} v něm není povolený.`}
          {a.publicNets.length > 0 && ` Síť ${a.publicNets.join(', ')} je nastavená jako veřejná.`}
          <div className="row-actions" style={{ marginTop: 8 }}>
            <button type="button" className="btn sm" disabled={busy} onClick={() => void allow()}>
              {busy ? 'Čekám na Windows…' : 'Povolit ve firewallu'}
            </button>
            <span className="c4">Windows se zeptá na souhlas správce.</span>
          </div>
        </div>
      )}
      {a?.firewallOk && <p className="c4 ok-line">Firewall: port {port} je povolený pro místní síť.</p>}
      {a?.better && (
        <div className="warnbox">
          Adresa vede na virtuální síť ({a.addresses.find((x) => x.current)?.alias}). Telefon na Wi-Fi spíš najde{' '}
          <span className="mono">{a.better.url}</span>.
          <div className="row-actions" style={{ marginTop: 8 }}>
            <button type="button" className="btn sm" onClick={() => onPick(a.better!.url)}>
              Použít tuto adresu
            </button>
          </div>
        </div>
      )}
      {a?.currentMissing && <div className="warnbox">Adresa v odkazu už tomuto počítači nepatří. Vypněte a zapněte most.</div>}
      {msg && <p className="b6" style={{ margin: '8px 0 0' }}>{msg}</p>}

      <button type="button" className="linkbtn" onClick={() => setOpen(!open)} aria-expanded={open}>
        Telefon se nepřipojí?
      </button>
      {open && (
        <div className="bridge-tips">
          <ol className="b6">
            <li>Telefon musí být na stejné Wi-Fi jako tento počítač, ne na síti pro hosty a ne na mobilních datech.</li>
            <li>Adresu pište přesně i s <span className="mono">http://</span> a číslem <span className="mono">:{port}</span>.</li>
            <li>Pokud stránka pořád neodpovídá, Wi-Fi kanceláře možná nedovolí zařízením vidět se navzájem (izolace klientů). To nastaví správce sítě.</li>
          </ol>
          {others.length > 0 && (
            <>
              <span className="c4">Další adresy tohoto počítače, zkuste je v telefonu:</span>
              <ul className="addr-list">
                {others.map((x) => (
                  <li key={x.ip}>
                    <span className="mono">{x.url}</span>
                    <span className="c4">
                      {x.alias}
                      {x.virtual && ' · virtuální'}
                    </span>
                    <button type="button" className="btn g sm" onClick={() => onPick(x.url)}>
                      Ukázat QR
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          <button type="button" className="btn g sm" onClick={() => void check()}>
            Zkontrolovat znovu
          </button>
        </div>
      )}
    </div>
  )
}
