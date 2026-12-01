import { useState } from 'react'
import { AI_PROVIDERS, type AiProviderId } from '../core/ai'
import { aresByIco, aresSearch, validIco } from '../core/ares'
import { addDays, normFirm, todayLocal } from '../core/leads'
import { parseScanResponse, SCAN_PROMPT, type CardDraft } from '../core/scan'
import { http, openUrl } from '../platform'
import { Icon } from './Icon'
import { LeadForm } from './LeadForm'
import { go, plural, useToast } from './store'

interface ScanState {
  met: string
  metDate: string
  queue: (CardDraft & { aresNote?: string })[]
  index: number
  saved: number
}

const KEY = 'ak-leady:scan'
const AI_KEY = 'ak-leady:ai'

function load(): ScanState {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as ScanState | null
    if (s?.queue) return s
  } catch {
    /* nový sken */
  }
  return { met: '', metDate: todayLocal(), queue: [], index: 0, saved: 0 }
}

function store(s: ScanState) {
  try {
    if (s.queue.length) localStorage.setItem(KEY, JSON.stringify(s))
    else localStorage.removeItem(KEY)
  } catch {
    /* nevadí */
  }
}

/** Doplní firmu z ARES: podle IČO, jinak podle názvu, když je shoda jednoznačná. */
async function enrich(card: CardDraft): Promise<CardDraft & { aresNote?: string }> {
  try {
    if (card.ico && validIco(card.ico)) {
      const s = await aresByIco(http, card.ico)
      if (s) return { ...card, firm: s.firm, ico: s.ico, address: s.address, aresNote: 'Firma ověřena v ARES podle IČO.' }
    }
    if (card.ico && !validIco(card.ico)) return { ...card, aresNote: 'IČO z vizitky nemá platný kontrolní součet, zkontrolujte ho.' }
    if (card.firm) {
      const list = await aresSearch(http, card.firm, 5)
      const exact = list.filter((s) => normFirm(s.firm) === normFirm(card.firm ?? ''))
      const hit = exact.length === 1 ? exact[0] : list.length === 1 ? list[0] : null
      if (hit) return { ...card, firm: hit.firm, ico: hit.ico, address: hit.address, aresNote: 'IČO doplněno z ARES podle názvu, ověřte.' }
      if (list.length) return { ...card, aresNote: 'V ARES je víc firem s podobným názvem, vyberte tlačítkem Najít firmu v ARES.' }
    }
  } catch {
    return { ...card, aresNote: 'ARES teď není dostupný.' }
  }
  return card
}

export function ScanPage() {
  const toast = useToast()
  const [s, setS] = useState<ScanState>(load)
  const [prov, setProv] = useState<AiProviderId>(() => (localStorage.getItem(AI_KEY) as AiProviderId) || 'chatgpt')
  const [answer, setAnswer] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const p = AI_PROVIDERS.find((x) => x.id === prov) ?? AI_PROVIDERS[0]
  const update = (next: ScanState) => {
    setS(next)
    store(next)
  }

  const openAi = async () => {
    try {
      await navigator.clipboard.writeText(SCAN_PROMPT)
    } catch {
      /* schránka nemusí být dostupná */
    }
    if (p.url) await openUrl(p.url(SCAN_PROMPT))
    toast(p.url ? 'Zadání je v konverzaci i ve schránce. Přetáhněte do ní fotky vizitek.' : 'Zadání je ve schránce.')
  }

  const read = async () => {
    setError('')
    const cards = parseScanResponse(answer)
    if (!cards.length) {
      setError('V odpovědi jsem nenašel žádnou vizitku. Zkopírujte celou odpověď AI včetně bloku json.')
      return
    }
    setBusy(true)
    const queue = await Promise.all(cards.map(enrich))
    setBusy(false)
    setAnswer('')
    update({ ...s, queue, index: 0, saved: 0 })
  }

  const finish = (saved: number) => {
    update({ ...s, queue: [], index: 0, saved: 0 })
    toast(saved ? `Uloženo: ${plural(saved, 'lead', 'leady', 'leadů')}.` : 'Sken ukončen.')
    go('leady')
  }

  const next = (savedNow: boolean) => {
    const saved = s.saved + (savedNow ? 1 : 0)
    if (s.index + 1 >= s.queue.length) finish(saved)
    else update({ ...s, index: s.index + 1, saved })
  }

  // ---------- kontrola jednotlivých vizitek ----------
  if (s.queue.length) {
    const card = s.queue[s.index]
    const { address, aresNote, ...fields } = card
    const aiKeys = Object.keys(fields)
    return (
      <LeadForm
        key={s.index}
        initial={{ ...fields, met: s.met, metDate: s.metDate, next: 'Poslat email s poděkováním za setkání', due: addDays(todayLocal(), 2) }}
        aiKeys={aiKeys}
        heading={
          <div className="tools r">
            <h1 className="h4 grow">
              Vizitka {s.index + 1} z {s.queue.length}
            </h1>
            <button className="btn g sm" onClick={() => finish(s.saved)}>
              Ukončit sken
            </button>
            {(aresNote || address) && <p className="c4 full" style={{ width: '100%', margin: 0 }}>{[aresNote, address].filter(Boolean).join(' ')}</p>}
          </div>
        }
        onDone={() => next(true)}
        onSkip={() => next(false)}
      />
    )
  }

  // ---------- zadání a vložení odpovědi ----------
  return (
    <>
      <div className="tools r">
        <h1 className="h4 grow">Sken vizitek</h1>
        <a className="btn g sm" href="#/novy">
          Zadat ručně
        </a>
      </div>
      <div className="bento">
        <section className="card glass c6 r" style={{ ['--i' as string]: 1 }}>
          <h2 className="h6" style={{ marginBottom: 16 }}>
            1. Pošlete fotky do své AI
          </h2>
          <div className="form" style={{ gridTemplateColumns: 'minmax(0,1fr)' }}>
            <div>
              <label htmlFor="sc-ai">AI</label>
              <select
                className="f"
                id="sc-ai"
                value={prov}
                onChange={(e) => {
                  setProv(e.target.value as AiProviderId)
                  localStorage.setItem(AI_KEY, e.target.value)
                }}
              >
                {AI_PROVIDERS.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="row-actions">
              <button className="btn" onClick={() => void openAi()}>
                <Icon name="spark" />
                {p.url ? `Otevřít v ${p.name}` : 'Zkopírovat zadání'}
              </button>
            </div>
            <p className="b6" style={{ margin: 0 }}>
              Do otevřené konverzace přetáhněte fotky vizitek, klidně více najednou, a odešlete. Pokud tam zadání není, vložte ho ze schránky (Ctrl+V).
            </p>
            <div className="form">
              <div>
                <label htmlFor="sc-met">Kde jsme se potkali</label>
                <input className="f" id="sc-met" value={s.met} placeholder="Například raut HK Ostrava" onChange={(e) => setS({ ...s, met: e.target.value })} />
              </div>
              <div>
                <label htmlFor="sc-date">Kdy</label>
                <input className="f" id="sc-date" type="date" value={s.metDate} onChange={(e) => setS({ ...s, metDate: e.target.value })} />
              </div>
            </div>
          </div>
        </section>
        <section className="card glass c6 r" style={{ ['--i' as string]: 2 }}>
          <h2 className="h6" style={{ marginBottom: 16 }}>
            2. Vložte odpověď AI
          </h2>
          <textarea
            className="f"
            style={{ minHeight: 200 }}
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            placeholder="Zkopírujte sem celou odpověď (blok json)"
            aria-label="Odpověď AI"
          />
          {error && <div className="err">{error}</div>}
          <div className="row-actions" style={{ marginTop: 12 }}>
            <button className="btn" disabled={!answer.trim() || busy} onClick={() => void read()}>
              {busy ? 'Dohledávám v ARES…' : 'Načíst vizitky'}
            </button>
            <span className="c4">Pak každou zkontrolujete a uložíte.</span>
          </div>
        </section>
      </div>
    </>
  )
}
