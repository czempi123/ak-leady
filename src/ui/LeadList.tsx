import { useState } from 'react'
import { formatDate, matchesQuery, todayLocal } from '../core/leads'
import { STAGES } from '../core/types'
import { Icon } from './Icon'
import { DuePill } from './Overview'
import { go, useRepo } from './store'

const FILTER_KEY = 'ak-leady:filter'

function loadFilter(): { q: string; stage: number; mine: boolean } {
  try {
    return { q: '', stage: -1, mine: false, ...JSON.parse(sessionStorage.getItem(FILTER_KEY) ?? '{}') }
  } catch {
    return { q: '', stage: -1, mine: false }
  }
}

export function LeadList() {
  const repo = useRepo()
  const [f, setF] = useState(loadFilter)
  const update = (patch: Partial<typeof f>) => {
    const next = { ...f, ...patch }
    setF(next)
    try {
      sessionStorage.setItem(FILTER_KEY, JSON.stringify(next))
    } catch {
      /* nevadí */
    }
  }
  const today = todayLocal()
  const all = repo.leads()
  const base = all.filter((l) => (!f.mine || l.owner === repo.user) && matchesQuery(l, f.q))
  const list = base
    .filter((l) => f.stage < 0 || l.stage === f.stage)
    .sort((a, b) => ((a.due || '9') === (b.due || '9') ? b.createdAt - a.createdAt : (a.due || '9') < (b.due || '9') ? -1 : 1))

  return (
    <>
      <div className="tools r">
        <h1 className="h4" style={{ flex: '1 1 200px' }}>
          Leady
        </h1>
        <label className="search glass" htmlFor="q">
          <Icon name="search" />
          <input id="q" placeholder="Jméno, firma, akce, štítek" value={f.q} onChange={(e) => update({ q: e.target.value })} autoComplete="off" />
        </label>
        <a className="btn g" href="#/stret">
          Střet zájmů
        </a>
        <a className="btn" href="#/novy">
          <Icon name="plus" />
          Nový
        </a>
      </div>
      <div className="chips r" role="group" aria-label="Filtr" style={{ ['--i' as string]: 1 }}>
        <button className="chip" aria-pressed={f.mine} onClick={() => update({ mine: !f.mine })}>
          Moje
        </button>
        <button className="chip" aria-pressed={f.stage < 0} onClick={() => update({ stage: -1 })}>
          Vše {base.length}
        </button>
        {STAGES.map((s, i) => (
          <button key={s} className="chip" aria-pressed={f.stage === i} onClick={() => update({ stage: i })}>
            {s} {base.filter((l) => l.stage === i).length}
          </button>
        ))}
      </div>
      <section className="card glass r" style={{ ['--i' as string]: 2 }}>
        {list.length ? (
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>Kontakt</th>
                  <th className="hm">Firma</th>
                  <th className="hm">Kde jsme se potkali</th>
                  <th className="hm">Stav</th>
                  <th>Další krok</th>
                </tr>
              </thead>
              <tbody>
                {list.map((l) => (
                  <tr key={l.id} tabIndex={0} onClick={() => go(`lead/${l.id}`)} onKeyDown={(e) => e.key === 'Enter' && go(`lead/${l.id}`)}>
                    <td>
                      <span className="t3">{l.name || '—'}</span>
                      <br />
                      <span className="b6">{l.role}</span>
                      <span className="b6 mo">{[l.firm, STAGES[l.stage]].filter(Boolean).join(' · ')}</span>
                    </td>
                    <td className="hm">
                      <span className="t4">{l.firm}</span>
                      <br />
                      <span className="b6">{l.obor}</span>
                    </td>
                    <td className="hm">
                      <span className="t4">{l.met}</span>
                      <br />
                      <span className="b6">{formatDate(l.metDate)}</span>
                    </td>
                    <td className="hm">
                      <span className="pill q">{STAGES[l.stage]}</span>
                    </td>
                    <td>
                      <span className="b6" style={{ display: 'block', marginBottom: 4 }}>
                        {l.next}
                      </span>
                      {l.next && <DuePill lead={l} today={today} />}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty">
            <Icon name="search" />
            <span className="h6">{all.length ? 'Nic jsme nenašli' : 'Zatím žádné leady'}</span>
            {all.length ? (
              <button className="btn g" onClick={() => update({ q: '', stage: -1, mine: false })}>
                Zrušit filtr
              </button>
            ) : (
              <a className="btn" href="#/novy">
                Přidat první lead
              </a>
            )}
          </div>
        )}
      </section>
    </>
  )
}
