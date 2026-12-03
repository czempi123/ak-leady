import { useEffect, useRef, useState, type FormEvent } from 'react'
import { AI_CONTEXT, AI_PROVIDERS, buildResearchPrompt, type AiContextKey, type AiProviderId } from '../core/ai'
import { dueIn, stageAfter, suggestNext } from '../core/followup'
import { googleCalendarUrl } from '../core/ics'
import { calendarItem, formatDate, initials, todayLocal } from '../core/leads'
import { CHANNELS, STAGES, type Lead, type Stage } from '../core/types'
import { isDesktop, loadSettings, openCalendarItem, openLeadFolder, openUrl } from '../platform'
import { Icon } from './Icon'
import { EmailCard, PasteEmail } from './EmailCard'
import { DuePill } from './Overview'
import { go, useRepo, useToast } from './store'

export function LeadDetail({ id }: { id: string }) {
  const repo = useRepo()
  const lead = repo.lead(id)
  if (!lead) {
    return (
      <div className="empty">
        <span className="h6">Lead nenalezen</span>
        <a className="btn g" href="#/leady">
          Zpět na leady
        </a>
      </div>
    )
  }
  return (
    <>
      <div className="back r">
        <a className="btn g sm" href="#/leady">
          <Icon name="back" />
          Leady
        </a>
      </div>
      <div className="bento">
        <section className="card glass c8 r" style={{ ['--i' as string]: 1 }}>
          <div className="prof">
            <div className="av">{initials(lead.name)}</div>
            <div className="grow">
              <h1 className="h4">{lead.name || lead.firm}</h1>
              <span className="b6">{[lead.role, lead.firm].filter(Boolean).join(', ')}</span>
            </div>
            {isDesktop && <FolderButton lead={lead} />}
            <a className="btn g sm" href={`#/upravit/${lead.id}`}>
              <Icon name="edit" />
              Upravit
            </a>
          </div>
          <div className="steps" role="group" aria-label="Stav spolupráce">
            {STAGES.map((s, i) => (
              <button
                key={s}
                className={i < lead.stage ? 'done' : ''}
                aria-current={i === lead.stage ? 'step' : undefined}
                onClick={() => i !== lead.stage && repo.updateLead(lead.id, { stage: i as Stage })}
              >
                {s}
              </button>
            ))}
          </div>
          <NextStep key={lead.next ? 'plan' : 'bez'} lead={lead} />
          <History lead={lead} />
        </section>
        <div className="c4c" style={{ display: 'grid', gap: 16, alignContent: 'start' }}>
          <EmailCard lead={lead} />
          <AiCard lead={lead} />
          <Contact lead={lead} />
        </div>
      </div>
    </>
  )
}

/** Složka leadu na O disku (vizitky, smlouvy, přílohy). */
function FolderButton({ lead }: { lead: Lead }) {
  const toast = useToast()
  const open = () => {
    const label = [lead.firm, lead.name].filter(Boolean).join(' – ') || 'Lead'
    void openLeadFolder(loadSettings()?.dataDir ?? '', lead.id, label).catch((e) => toast(`Složku se nepodařilo otevřít: ${String(e)}`))
  }
  return (
    <button className="btn g sm" onClick={open} title="Složka leadu v O:\CRM\Leady">
      Složka
    </button>
  )
}

function NextStep({ lead }: { lead: Lead }) {
  const repo = useRepo()
  const toast = useToast()
  const [edit, setEdit] = useState(!lead.next)
  const [cal, setCal] = useState(false)
  const [draft, setDraft] = useState({ next: lead.next, due: lead.due, dueTime: lead.dueTime })
  const [minutes, setMinutes] = useState(30)
  const today = todayLocal()

  const save = (e: FormEvent) => {
    e.preventDefault()
    if (!draft.next.trim()) return
    repo.updateLead(lead.id, { next: draft.next.trim(), due: draft.due, dueTime: draft.dueTime })
    setEdit(false)
  }

  const suggestions = suggestNext(lead.stage)
  const done = () => {
    repo.addInteraction({ leadId: lead.id, channel: 'Splněno', text: lead.next, date: today })
    // Navržený další krok se uloží hned (nic nezapadne) a nechá se upravit.
    const s = suggestions[0]
    const next = { next: s.text, due: dueIn(today, s.days), dueTime: '' }
    repo.updateLead(lead.id, next)
    setDraft(next)
    setCal(false)
    setEdit(true)
    toast('Hotovo. Další krok je navržený, můžete ho změnit.')
  }

  if (edit) {
    return (
      <form className="next nextedit" onSubmit={save}>
        <span className="c4">Další krok</span>
        <input className="f" value={draft.next} onChange={(e) => setDraft({ ...draft, next: e.target.value })} placeholder="Například zavolat kvůli nabídce" aria-label="Další krok" autoFocus />
        <div className="chips" role="group" aria-label="Návrhy" style={{ margin: 0 }}>
          {suggestions.map((x) => (
            <button key={x.text} type="button" className="chip sm" aria-pressed={draft.next === x.text} onClick={() => setDraft({ ...draft, next: x.text, due: dueIn(today, x.days) })}>
              {x.text}
            </button>
          ))}
        </div>
        <div className="row-actions">
          <input className="f fit" type="date" value={draft.due} onChange={(e) => setDraft({ ...draft, due: e.target.value })} aria-label="Termín" />
          <input className="f fit" type="time" value={draft.dueTime} onChange={(e) => setDraft({ ...draft, dueTime: e.target.value })} aria-label="Čas" />
          {[1, 7, 14].map((d) => (
            <button key={d} type="button" className="chip sm" onClick={() => setDraft({ ...draft, due: dueIn(today, d) })}>
              {d === 1 ? 'zítra' : d === 7 ? 'za týden' : 'za 14 dní'}
            </button>
          ))}
          <span className="grow" />
          {lead.next && (
            <button type="button" className="btn g sm" onClick={() => setEdit(false)}>
              Zrušit
            </button>
          )}
          <button className="btn sm" disabled={!draft.next.trim()}>
            Uložit
          </button>
        </div>
      </form>
    )
  }

  return (
    <>
      <div className="next">
        <div className="who">
          <span className="c4">Další krok</span>
          <b>{lead.next}</b>
        </div>
        <DuePill lead={lead} today={today} />
        {lead.dueTime && <span className="c4 mono">{lead.dueTime}</span>}
        <button className="btn g sm" aria-label="Upravit krok" onClick={() => (setDraft({ next: lead.next, due: lead.due, dueTime: lead.dueTime }), setEdit(true))}>
          <Icon name="edit" />
        </button>
        {lead.due && (
          <button className="btn g sm" aria-expanded={cal} onClick={() => setCal(!cal)}>
            <Icon name="cal" />
            Do kalendáře
          </button>
        )}
        <button className="btn sm" onClick={done}>
          <Icon name="check" />
          Hotovo
        </button>
      </div>
      {cal && lead.due && (
        <div className="calp glass">
          <div className="row-actions">
            <label style={{ margin: 0 }}>Délka</label>
            <select className="f fit" value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>
              {[15, 30, 60, 90].map((m) => (
                <option key={m} value={m}>
                  {m} min
                </option>
              ))}
            </select>
            <button className="btn sm" onClick={() => void openCalendarItem(calendarItem(lead, lead.dueTime, minutes)).catch((e) => toast(String(e)))}>
              Outlook
            </button>
            <button className="btn g sm" onClick={() => void openUrl(googleCalendarUrl(calendarItem(lead, lead.dueTime, minutes)))}>
              Google kalendář
            </button>
            <span className="c4">
              {formatDate(lead.due)} v {lead.dueTime || '9:00'}
            </span>
          </div>
        </div>
      )}
    </>
  )
}

/** Klik na telefon nebo email u kontaktu připraví zápis do historie. */
const LOG_EVENT = 'ak-leady:log'
const prepareLog = (channel: string) => window.dispatchEvent(new CustomEvent(LOG_EVENT, { detail: channel }))

function History({ lead }: { lead: Lead }) {
  const repo = useRepo()
  const toast = useToast()
  const today = todayLocal()
  const note = useRef<HTMLInputElement>(null)
  const [channel, setChannel] = useState('Telefon')
  const [text, setText] = useState('')
  const [date, setDate] = useState(today)
  const [pasting, setPasting] = useState(false)
  const items = repo.interactions(lead.id)

  useEffect(() => {
    const on = (e: Event) => {
      setChannel((e as CustomEvent<string>).detail)
      note.current?.focus()
      note.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    }
    window.addEventListener(LOG_EVENT, on)
    return () => window.removeEventListener(LOG_EVENT, on)
  }, [])

  const add = (e: FormEvent) => {
    e.preventDefault()
    if (!text.trim()) return
    repo.addInteraction({ leadId: lead.id, channel, text: text.trim(), date })
    // Stav se posune sám (hovor = Kontaktován, schůzka = Schůzka) a bez plánu se navrhne další krok.
    const stage = stageAfter(lead.stage, channel)
    const update: Partial<Lead> = stage !== lead.stage ? { stage } : {}
    if (!lead.next) {
      const s = suggestNext(stage)[0]
      Object.assign(update, { next: s.text, due: dueIn(today, s.days), dueTime: '' })
      toast(`Zapsáno. Další krok: ${s.text}, ${formatDate(update.due!)}.`)
    }
    if (Object.keys(update).length) repo.updateLead(lead.id, update)
    setText('')
    setDate(today)
  }

  return (
    <>
      <h2 className="h6" style={{ marginTop: 32 }}>
        Historie kontaktu
      </h2>
      <form className="addi" onSubmit={add}>
        <select className="f a-ch" value={channel} onChange={(e) => setChannel(e.target.value)} aria-label="Kanál">
          {CHANNELS.filter((c) => c !== 'Splněno').map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <input ref={note} className="f a-tx" value={text} onChange={(e) => setText(e.target.value)} placeholder="Co jsme probrali" aria-label="Poznámka" />
        <input className="f a-dt" type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Datum" />
        <button className="btn g a-bt" disabled={!text.trim()}>
          Zapsat
        </button>
      </form>
      {pasting ? (
        <PasteEmail lead={lead} onDone={() => setPasting(false)} />
      ) : (
        <button type="button" className="linkbtn" onClick={() => setPasting(true)}>
          Vložit email z Outlooku
        </button>
      )}
      <div className="tl">
        {items.map((i) => (
          <div className="ev" key={i.id}>
            <span className="c4">
              {formatDate(i.date)} · {i.channel} · {i.author}
              <button className="del" onClick={() => repo.deleteInteraction(i.id)}>
                smazat
              </button>
            </span>
            <p className="b6" style={{ margin: '4px 0 0', color: 'var(--ink)', whiteSpace: 'pre-wrap' }}>
              {i.text}
            </p>
          </div>
        ))}
        {!items.length && <p className="b6">Zatím nic.</p>}
      </div>
    </>
  )
}

const AI_KEY = 'ak-leady:ai'

function AiCard({ lead }: { lead: Lead }) {
  const repo = useRepo()
  const toast = useToast()
  const [prov, setProv] = useState<AiProviderId>(() => (localStorage.getItem(AI_KEY) as AiProviderId) || 'chatgpt')
  const [ctx, setCtx] = useState<Record<AiContextKey, boolean>>({ firma: true, obor: true, osoba: true, stitky: true, setkani: true, stav: true })
  const [paste, setPaste] = useState<string | null>(null)
  const p = AI_PROVIDERS.find((x) => x.id === prov) ?? AI_PROVIDERS[0]

  const run = async () => {
    const prompt = buildResearchPrompt(lead, ctx)
    try {
      await navigator.clipboard.writeText(prompt)
    } catch {
      /* schránka nemusí být dostupná */
    }
    if (p.url) await openUrl(p.url(prompt))
    toast(p.url ? `Otevřeno v ${p.name}. Zadání je i ve schránce.` : 'Zadání je ve schránce.')
    setPaste(lead.research)
  }

  return (
    <section className="card glass aiCard r" style={{ ['--i' as string]: 2 }}>
      <div className="head">
        <h2 className="h6">AI rešerše</h2>
        <Icon name="spark" />
      </div>
      {lead.research && paste === null && (
        <>
          <p className="research">{lead.research}</p>
          <div className="row-actions" style={{ marginBottom: 16 }}>
            <button className="btn g sm" onClick={() => setPaste(lead.research)}>
              Upravit
            </button>
          </div>
        </>
      )}
      {paste !== null ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            repo.updateLead(lead.id, { research: paste.trim() })
            setPaste(null)
          }}
        >
          <label htmlFor="ai-res">Výsledek z AI</label>
          <textarea className="f" id="ai-res" value={paste} onChange={(e) => setPaste(e.target.value)} placeholder="Vložte odpověď AI" />
          <div className="row-actions" style={{ marginTop: 8 }}>
            <button className="btn sm">Uložit</button>
            <button type="button" className="btn g sm" onClick={() => setPaste(null)}>
              Zrušit
            </button>
          </div>
        </form>
      ) : (
        <>
          <label htmlFor="aiprov">AI</label>
          <select
            className="f"
            id="aiprov"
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
          <p className="c4" style={{ margin: '16px 0 8px' }}>
            Do AI se pošle
          </p>
          <div className="chips" style={{ margin: '0 0 8px' }}>
            {AI_CONTEXT.map(([k, t]) => (
              <button key={k} className="chip sm" aria-pressed={ctx[k]} onClick={() => setCtx({ ...ctx, [k]: !ctx[k] })}>
                {t}
              </button>
            ))}
          </div>
          <p className="c4" style={{ margin: '0 0 16px' }}>
            <Icon name="lock" size={12} /> Poznámky, historie ani kontakty se neposílají.
          </p>
          <div className="row-actions">
            <button className="btn" onClick={() => void run()}>
              {p.url ? `Otevřít v ${p.name}` : 'Zkopírovat zadání'}
            </button>
            <button className="btn g sm" onClick={() => setPaste(lead.research)}>
              Vložit výsledek
            </button>
          </div>
        </>
      )}
    </section>
  )
}

function Contact({ lead }: { lead: Lead }) {
  const repo = useRepo()
  const [confirm, setConfirm] = useState(false)
  const web = lead.web && (/^https?:\/\//.test(lead.web) ? lead.web : `https://${lead.web}`)
  return (
    <section className="card glass r" style={{ ['--i' as string]: 3 }}>
      <h2 className="h6" style={{ marginBottom: 16 }}>
        Kontakt
      </h2>
      <dl className="dl">
        {lead.email && (
          <>
            <dt>Email</dt>
            <dd>
              <a href={`mailto:${lead.email}`} onClick={() => prepareLog('Email')}>
                {lead.email}
              </a>
            </dd>
          </>
        )}
        {lead.tel && (
          <>
            <dt>Telefon</dt>
            <dd className="mono">
              <a href={`tel:${lead.tel.replace(/\s/g, '')}`} onClick={() => prepareLog('Telefon')}>
                {lead.tel}
              </a>
            </dd>
          </>
        )}
        {web && (
          <>
            <dt>Web</dt>
            <dd>
              <a
                href={web}
                onClick={(e) => {
                  e.preventDefault()
                  void openUrl(web)
                }}
              >
                {lead.web}
              </a>
            </dd>
          </>
        )}
        {lead.ico && (
          <>
            <dt>IČO</dt>
            <dd className="mono">{lead.ico}</dd>
          </>
        )}
        {lead.obor && (
          <>
            <dt>Obor</dt>
            <dd>{lead.obor}</dd>
          </>
        )}
        {(lead.met || lead.metDate) && (
          <>
            <dt>Potkali jsme se</dt>
            <dd>{[lead.met, formatDate(lead.metDate)].filter(Boolean).join(', ')}</dd>
          </>
        )}
        {lead.tags.length > 0 && (
          <>
            <dt>Štítky</dt>
            <dd>
              {lead.tags.map((t) => (
                <span key={t} className="pill q" style={{ marginRight: 4 }}>
                  {t}
                </span>
              ))}
            </dd>
          </>
        )}
        {(lead.counterparties ?? []).length > 0 && (
          <>
            <dt>Protistrany</dt>
            <dd style={{ whiteSpace: 'pre-line' }}>{lead.counterparties.join('\n')}</dd>
          </>
        )}
        <dt>Vlastník</dt>
        <dd>{lead.owner || '—'}</dd>
      </dl>
      <div className="row-actions" style={{ marginTop: 24 }}>
        {confirm ? (
          <>
            <button
              className="btn danger sm"
              onClick={() => {
                repo.deleteLead(lead.id)
                go('leady')
              }}
            >
              Opravdu smazat
            </button>
            <button className="btn g sm" onClick={() => setConfirm(false)}>
              Ne
            </button>
          </>
        ) : (
          <button className="btn g sm" onClick={() => setConfirm(true)}>
            Smazat lead
          </button>
        )}
      </div>
    </section>
  )
}
