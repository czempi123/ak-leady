import type { ReactNode } from 'react'
import { dueState, formatDate, initials, todayLocal } from '../core/leads'
import { STAGES, type Lead } from '../core/types'
import { dueIn, reconnectList, suggestNext } from '../core/followup'
import { completeStep } from './actions'
import { Digest } from './Digest'
import { useCompanyNews } from './news'
import { Icon } from './Icon'
import { Reconnect } from './Reconnect'
import { go, plural, useRepo, useToast } from './store'

export function DuePill({ lead, today }: { lead: Lead; today: string }) {
  const st = dueState(lead.due, today)
  if (st === 'none') return <span className="pill q">bez termínu</span>
  const text = st === 'overdue' ? 'po termínu' : st === 'today' ? 'dnes' : formatDate(lead.due).replace(/ \d{4}$/, '')
  return <span className={`pill${st === 'overdue' || st === 'today' ? ' late' : ''}`}>{text}</span>
}

export function LeadRow({ lead, today, sub, pill = true, actions }: { lead: Lead; today: string; sub: string; pill?: boolean; actions?: ReactNode }) {
  return (
    <div
      className="row"
      role="link"
      tabIndex={0}
      onClick={() => go(`lead/${lead.id}`)}
      onKeyDown={(e) => e.key === 'Enter' && go(`lead/${lead.id}`)}
    >
      <div className="av">{initials(lead.name)}</div>
      <div className="who">
        <b>{lead.name || lead.firm}</b>
        <span className="b6">{sub}</span>
      </div>
      {pill && <DuePill lead={lead} today={today} />}
      {actions && (
        // Tlačítka v řádku neotevírají detail.
        <div className="row-act" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
          {actions}
        </div>
      )}
    </div>
  )
}

const WEEKDAY = new Intl.DateTimeFormat('cs-CZ', { weekday: 'long', day: 'numeric', month: 'long' })

export function Overview() {
  const repo = useRepo()
  const toast = useToast()
  const today = todayLocal()
  const leads = repo.leads()
  const open = leads.filter((l) => l.stage < 4)
  const todo = leads.filter((l) => l.next).sort((a, b) => (a.due || '9') < (b.due || '9') ? -1 : 1)
  const now = todo.filter((l) => l.due && l.due <= today)
  const waiting = todo.filter((l) => l.due && l.due < today).length
  // Kdo je dlouho bez kontaktu, je v „Ozvat se znovu“, sem nepatří dvakrát.
  const cold = new Set(reconnectList(leads, repo.interactions(), repo.user, today).map((c) => c.lead.id))
  const noStep = open.filter((l) => !l.next && !cold.has(l.id)).sort((a, b) => b.createdAt - a.createdAt)
  const cnt = STAGES.map((_, i) => leads.filter((l) => l.stage === i).length)
  const mx = Math.max(1, ...cnt)
  const news = useCompanyNews()
  const day = WEEKDAY.format(new Date(`${today}T12:00:00`))

  return (
    <>
      <section className="hero">
        <span className="c4 r" style={{ ['--i' as string]: 0 }}>
          {day.charAt(0).toUpperCase() + day.slice(1)}
        </span>
        <h1 className="h2 r" style={{ ['--i' as string]: 1 }}>
          {!leads.length
            ? 'Zatím tu nikdo není.'
            : now.length
              ? `Dnes se ozvěte ${plural(now.length, 'člověku', 'lidem', 'lidem')}.`
              : 'Na dnešek nic nečeká.'}
          {waiting > 0 && (
            <>
              <br />
              {plural(waiting, 'čeká', 'čekají', 'čeká')} po termínu.
            </>
          )}
        </h1>
        <div className="cta r" style={{ ['--i' as string]: 2 }}>
          <a className="btn" href="#/novy">
            <Icon name="plus" />
            Nový lead
          </a>
          <a className="btn g" href="#/sken">
            <Icon name="cam" />
            Sken vizitek
          </a>
          <a className="btn g" href="#/leady">
            Všechny leady
          </a>
          {news.count > 0 && (
            <button className="btn g" onClick={() => void news.run()}>
              <Icon name="spark" />
              Novinky firem
            </button>
          )}
        </div>
      </section>
      <Digest />
      <div className="bento">
        <section className="card glass c7 r" style={{ ['--i' as string]: 3 }}>
          <div className="head">
            <h2 className="h6">Další kroky</h2>
            <span className="c4">{todo.length}</span>
          </div>
          {todo.slice(0, 8).map((l) => (
            <LeadRow
              key={l.id}
              lead={l}
              today={today}
              sub={l.next}
              actions={
                l.due && l.due <= today ? (
                  <button
                    className="btn g sm"
                    aria-label={`Hotovo: ${l.next}`}
                    onClick={() => {
                      const n = completeStep(repo, l, today)
                      toast(`Hotovo. Další krok: ${n.text}, ${formatDate(n.due)}.`)
                    }}
                  >
                    <Icon name="check" />
                    <span className="lbl">Hotovo</span>
                  </button>
                ) : undefined
              }
            />
          ))}
          {!todo.length && <p className="b6">Žádné naplánované kroky.</p>}
          {todo.length > 8 && (
            <a className="btn g sm" href="#/leady" style={{ marginTop: 8 }}>
              Další {todo.length - 8}
            </a>
          )}
        </section>
        <div className="c5" style={{ display: 'grid', gap: 16, alignContent: 'start' }}>
          <Reconnect />
          <section className="card glass r" style={{ ['--i' as string]: 4 }}>
            <div className="head">
              <h2 className="h6">Stav spolupráce</h2>
              <span className="c4">{plural(leads.length, 'kontakt', 'kontakty', 'kontaktů')}</span>
            </div>
            <div className="fun">
              {STAGES.map((s, i) => (
                <div className="fr" key={s}>
                  <span className="t4">{s}</span>
                  <div className="track">
                    <i style={{ ['--v' as string]: cnt[i] / mx }}></i>
                  </div>
                  <span className="mono t4">{cnt[i]}</span>
                </div>
              ))}
            </div>
          </section>
          {noStep.length > 0 && (
            <section className="card glass r act-wrap" style={{ ['--i' as string]: 5 }}>
              <div className="head">
                <h2 className="h6">Bez dalšího kroku</h2>
                <span className="c4">{noStep.length}</span>
              </div>
              {noStep.slice(0, 5).map((l) => (
                <LeadRow
                  key={l.id}
                  lead={l}
                  today={today}
                  sub={[l.firm, l.met].filter(Boolean).join(' · ')}
                  pill={false}
                  actions={
                    <button
                      className="btn g sm"
                      onClick={() => {
                        const n = suggestNext(l.stage)[0]
                        const due = dueIn(today, n.days)
                        repo.updateLead(l.id, { next: n.text, due, dueTime: '' })
                        toast(`Naplánováno: ${n.text}, ${formatDate(due)}.`)
                      }}
                    >
                      Naplánovat
                    </button>
                  }
                />
              ))}
            </section>
          )}
        </div>
      </div>
    </>
  )
}
