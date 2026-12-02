import { useState, type FormEvent, type ReactNode } from 'react'
import { aresByIco, aresSearch, validIco, type AresSubject } from '../core/ares'
import { findConflicts, parseParties } from '../core/conflict'
import { addDays, calendarItem, findDuplicates, todayLocal } from '../core/leads'
import { STAGES, type Lead, type Stage } from '../core/types'
import { http, openCalendarItem } from '../platform'
import { Icon } from './Icon'
import { go, useRepo, useToast } from './store'

export type Draft = Omit<Lead, 'id' | 'createdAt' | 'deleted' | 'tags' | 'research' | 'counterparties'> & { tags: string; counterparties: string }

const FIELDS: [keyof Draft, string, string?, string?][] = [
  ['name', 'Jméno', 'text', 'Ing. Jana Nováková'],
  ['role', 'Pozice', 'text', 'Jednatelka'],
  ['firm', 'Firma', 'text', 'Firma s.r.o.'],
  ['ico', 'IČO', 'text', '12345678'],
  ['email', 'Email', 'email'],
  ['tel', 'Telefon', 'tel'],
  ['web', 'Web', 'text', 'firma.cz'],
  ['obor', 'Obor', 'text', 'Strojírenství'],
  ['met', 'Kde jsme se potkali', 'text', 'Podnikatelský večer HK'],
  ['metDate', 'Kdy', 'date'],
  ['tags', 'Štítky', 'text', 'smlouvy, pracovní právo'],
]

export function LeadForm({
  id,
  initial,
  aiKeys = [],
  heading,
  onDone,
  onSkip,
}: {
  id?: string
  /** Předvyplněné údaje (sken vizitky). */
  initial?: Partial<Draft>
  /** Pole vyplněná AI, zvýrazní se ke kontrole. */
  aiKeys?: string[]
  heading?: ReactNode
  onDone?: (leadId: string) => void
  onSkip?: () => void
}) {
  const repo = useRepo()
  const toast = useToast()
  const existing = id ? repo.lead(id) : undefined
  const today = todayLocal()
  const [d, setD] = useState<Draft>(() =>
    existing
      ? { ...existing, tags: existing.tags.join(', '), counterparties: (existing.counterparties ?? []).join('\n') }
      : {
          name: '', role: '', firm: '', ico: '', email: '', tel: '', web: '', obor: '',
          met: '', metDate: today, tags: '', counterparties: '', stage: 0, next: '', due: addDays(today, 3), dueTime: '', owner: repo.user,
          ...initial,
        },
  )
  const [toCal, setToCal] = useState(false)
  const [tried, setTried] = useState(false)
  const set = (k: keyof Draft, v: string | number) => setD((cur) => ({ ...cur, [k]: v }))
  const [ares, setAres] = useState<{ busy: boolean; msg: string; list: AresSubject[] }>({ busy: false, msg: '', list: [] })

  const pickAres = (s: AresSubject) => {
    setD((cur) => ({ ...cur, firm: s.firm, ico: s.ico }))
    setAres({ busy: false, msg: s.address, list: [] })
  }
  const lookupAres = async () => {
    setAres({ busy: true, msg: '', list: [] })
    try {
      if (d.ico.trim()) {
        if (!validIco(d.ico)) return setAres({ busy: false, msg: 'IČO nemá platný kontrolní součet. Zkontrolujte číslice.', list: [] })
        const s = await aresByIco(http, d.ico)
        if (s) pickAres(s)
        else setAres({ busy: false, msg: 'IČO v ARES nenalezeno.', list: [] })
      } else {
        const list = await aresSearch(http, d.firm)
        if (list.length === 1) pickAres(list[0])
        else setAres({ busy: false, msg: list.length ? 'Vyberte firmu:' : 'V ARES nic nenalezeno.', list })
      }
    } catch (err) {
      setAres({ busy: false, msg: `ARES není dostupný. ${err instanceof Error ? err.message : ''}`, list: [] })
    }
  }

  const dups = findDuplicates({ ...d, id, tags: [], counterparties: [] }, repo.leads())
  const conflicts = findConflicts(
    {
      id,
      parties: [...(d.firm.trim() ? [{ name: d.firm, ico: d.ico.replace(/\D/g, '') }] : []), ...(d.name.trim() ? [{ name: d.name, ico: '' }] : [])],
      counterparties: parseParties(d.counterparties),
    },
    repo.leads(),
  )
  const owners = [...new Set([repo.user, ...repo.leads().map((l) => l.owner)].filter(Boolean))].sort()
  const valid = !!(d.name.trim() || d.firm.trim())

  if (id && !existing) return <p className="b6">Lead nenalezen.</p>

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setTried(true)
    if (!valid) return
    const fields = {
      ...Object.fromEntries(Object.entries(d).map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v])),
      tags: d.tags.split(',').map((t) => t.trim()).filter(Boolean),
      counterparties: parseParties(d.counterparties),
      stage: Number(d.stage) as Stage,
      due: d.next.trim() ? d.due : '',
      dueTime: d.next.trim() ? d.dueTime : '',
    } as Partial<Lead>
    let leadId = id
    if (id && existing) {
      // Zapíšeme jen změněná pole, ať se nepřepíšou souběžné úpravy kolegů v jiných polích.
      const changed = Object.fromEntries(
        Object.entries(fields).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(existing[k as keyof Lead])),
      )
      if (Object.keys(changed).length) repo.updateLead(id, changed)
    } else {
      leadId = repo.createLead(fields)
      if (d.met.trim()) repo.addInteraction({ leadId, channel: 'Setkání', text: d.met.trim(), date: d.metDate || today })
    }
    if (toCal && fields.due) {
      const saved = repo.lead(leadId!)
      if (saved) await openCalendarItem(calendarItem(saved)).catch((err) => toast(String(err)))
    }
    toast(id ? 'Uloženo.' : 'Lead přidán.')
    if (onDone) onDone(leadId!)
    else go(`lead/${leadId}`)
  }

  return (
    <>
      {heading ?? (
        <div className="tools r">
          <a className="btn g sm" href={id ? `#/lead/${id}` : '#/leady'}>
            <Icon name="back" />
            Zpět
          </a>
          <h1 className="h4 grow">{id ? 'Upravit lead' : 'Nový lead'}</h1>
          {!id && (
            <a className="btn g sm" href="#/sken">
              Sken vizitek
            </a>
          )}
        </div>
      )}
      <section className="card glass r" style={{ ['--i' as string]: 1 }}>
        <form className="form" onSubmit={(e) => void submit(e)} noValidate>
          {FIELDS.map(([k, label, type, ph]) => (
            <div key={k}>
              <label htmlFor={`f-${k}`}>{label}</label>
              <input
                id={`f-${k}`}
                className={`f${tried && !valid && (k === 'name' || k === 'firm') ? ' bad' : ''}${aiKeys.includes(k) ? ' ai' : ''}`}
                type={type}
                value={String(d[k] ?? '')}
                placeholder={ph}
                onChange={(e) => set(k, e.target.value)}
                autoFocus={k === 'name' && !id}
              />
            </div>
          ))}
          <div>
            <label htmlFor="f-owner">Vlastník</label>
            <input id="f-owner" className="f" list="owners" value={d.owner} onChange={(e) => set('owner', e.target.value)} />
            <datalist id="owners">
              {owners.map((o) => (
                <option key={o} value={o} />
              ))}
            </datalist>
          </div>
          <div className="full row-actions">
            <button type="button" className="btn g sm" onClick={() => void lookupAres()} disabled={ares.busy || (!d.ico.trim() && d.firm.trim().length < 3)}>
              {ares.busy ? 'Hledám v ARES…' : d.ico.trim() ? 'Ověřit IČO v ARES' : 'Najít firmu v ARES'}
            </button>
            {ares.msg && <span className="c4">{ares.msg}</span>}
            {ares.list.map((x) => (
              <button type="button" key={x.ico} className="chip sm" onClick={() => pickAres(x)} title={x.address}>
                {x.firm} · {x.ico}
              </button>
            ))}
          </div>
          {tried && !valid && <div className="err full">Vyplňte jméno nebo firmu.</div>}
          {dups.length > 0 && (
            <div className="warnbox">
              Možná duplicita:{' '}
              {dups.slice(0, 3).map((x, i) => (
                <span key={x.lead.id}>
                  {i > 0 && ', '}
                  <a href={`#/lead/${x.lead.id}`}>{x.lead.name || x.lead.firm}</a> ({x.reason.toLowerCase()}
                  {x.lead.owner ? `, vlastní ${x.lead.owner}` : ''})
                </span>
              ))}
            </div>
          )}
          <div className="full">
            <label htmlFor="f-cp">Protistrany</label>
            <textarea
              id="f-cp"
              className="f"
              style={{ minHeight: 64 }}
              value={d.counterparties}
              placeholder="Jedna na řádek, ideálně s IČO, např. Ocel Třinec a.s., 12345678"
              onChange={(e) => set('counterparties', e.target.value)}
            />
          </div>
          {conflicts.length > 0 && (
            <div className={`warnbox full${conflicts.some((c) => c.serious) ? ' serious' : ''}`}>
              <b>Možný střet zájmů:</b>{' '}
              {conflicts.slice(0, 4).map((c, i) => (
                <span key={c.lead.id}>
                  {i > 0 && '; '}
                  <a href={`#/lead/${c.lead.id}`}>{c.reason}</a>
                </span>
              ))}
              . Ověřte ve spisové evidenci.
            </div>
          )}
          <div className="full">
            <label>Stav</label>
            <div className="chips" style={{ margin: 0 }}>
              {STAGES.map((s, i) => (
                <button type="button" key={s} className="chip sm" aria-pressed={Number(d.stage) === i} onClick={() => set('stage', i)}>
                  {s}
                </button>
              ))}
            </div>
          </div>
          <div className="full">
            <label htmlFor="f-next">Další krok</label>
            <input id="f-next" className="f" value={d.next} placeholder="Například poslat email s nabídkou" onChange={(e) => set('next', e.target.value)} />
          </div>
          <div>
            <label htmlFor="f-due">Termín</label>
            <input id="f-due" className="f" type="date" value={d.due} onChange={(e) => set('due', e.target.value)} disabled={!d.next.trim()} />
          </div>
          <div>
            <label htmlFor="f-time">Čas</label>
            <input id="f-time" className="f" type="time" value={d.dueTime} onChange={(e) => set('dueTime', e.target.value)} disabled={!d.next.trim()} />
          </div>
          <label className="chk">
            <input type="checkbox" checked={toCal} onChange={(e) => setToCal(e.target.checked)} disabled={!d.next.trim() || !d.due} /> Po uložení přidat do kalendáře
          </label>
          <div className="row-actions full">
            <button className="btn">{id ? 'Uložit' : 'Přidat lead'}</button>
            {onSkip && (
              <button type="button" className="btn g" onClick={onSkip}>
                Přeskočit
              </button>
            )}
          </div>
        </form>
      </section>
    </>
  )
}
