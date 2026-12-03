import { reconnectList } from '../core/followup'
import { todayLocal } from '../core/leads'
import { STAGES } from '../core/types'
import { planReconnect, snooze } from './actions'
import { LeadRow } from './Overview'
import { plural, useRepo, useToast } from './store'

const SHOW = 5

/** Koho oslovit znovu: aplikace sama vybere lidi dlouho bez kontaktu, stačí jeden klik. */
export function Reconnect() {
  const repo = useRepo()
  const toast = useToast()
  const today = todayLocal()
  const list = reconnectList(repo.leads(), repo.interactions(), repo.user, today)
  if (!list.length) return null
  return (
    <section className="card glass r reconnect act-wrap" style={{ ['--i' as string]: 4 }}>
      <div className="head">
        <h2 className="h6">Ozvat se znovu</h2>
        <span className="c4">{list.length}</span>
      </div>
      {list.slice(0, SHOW).map(({ lead, days }) => (
        <LeadRow
          key={lead.id}
          lead={lead}
          today={today}
          pill={false}
          sub={`${plural(days, 'den', 'dny', 'dní')} bez kontaktu · ${STAGES[lead.stage]}`}
          actions={
            <>
              <button
                className="btn sm"
                onClick={() => {
                  planReconnect(repo, lead, today)
                  toast('Naplánováno na dnešek.')
                }}
              >
                Naplánovat
              </button>
              <button className="btn g sm" onClick={() => toast(`Připomenu ${snooze(repo, lead, today)}.`)}>
                Teď ne
              </button>
            </>
          }
        />
      ))}
      {list.length > SHOW && <p className="c4" style={{ margin: '8px 0 0' }}>Další se ukážou, až tyhle vyřešíte.</p>}
    </section>
  )
}
