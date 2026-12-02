import { useState } from 'react'
import { buildDigest, digestHasNews } from '../core/digest'
import { formatDate, todayLocal } from '../core/leads'
import { userDir } from '../core/storage'
import type { Lead } from '../core/types'
import { Icon } from './Icon'
import { LeadRow } from './Overview'
import { useCompanyNews } from './news'
import { plural, useRepo } from './store'

const DAY = 86_400_000

interface Seen {
  day: string
  at: number
}

function key(user: string) {
  return `ak-leady:digest:${userDir(user)}`
}

function loadSeen(user: string): Seen | null {
  try {
    return JSON.parse(localStorage.getItem(key(user)) ?? 'null') as Seen | null
  } catch {
    return null
  }
}

function initial(user: string): { seen: Seen | null; since: number } {
  const seen = loadSeen(user)
  return { seen, since: seen?.at ?? Date.now() - DAY }
}

function markSeen(user: string, day: string): Seen {
  const s = { day, at: Date.now() }
  try {
    localStorage.setItem(key(user), JSON.stringify(s))
  } catch {
    /* nevadí, souhrn se ukáže znovu */
  }
  return s
}

/** Ranní souhrn: ukáže se při prvním otevření dne, dokud ho uživatel nezavře. */
export function Digest() {
  const repo = useRepo()
  const news = useCompanyNews()
  const today = todayLocal()
  // Poprvé bereme jako „od včerejška“, ať se neukážou všechny leady kolegů jako nové.
  const [{ seen, since }, setState] = useState(() => initial(repo.user))
  if (seen?.day === today) return null
  const d = buildDigest(repo.leads(), repo.interactions(), repo.user, today, since)
  if (!digestHasNews(d) && !news.count) return null
  const close = () => setState({ seen: markSeen(repo.user, today), since })
  const overdue = d.mine.filter((l) => l.due < today).length
  const groups: { title: string; rows: { lead: Lead; sub: string; pill?: boolean }[] }[] = [
    {
      title: overdue ? `Vaše kroky na dnešek, ${overdue} po termínu` : 'Vaše kroky na dnešek',
      rows: d.mine.map((lead) => ({ lead, sub: lead.next, pill: true })),
    },
    { title: 'Nové od kolegů', rows: d.newFromOthers.map((lead) => ({ lead, sub: [lead.owner, lead.firm].filter(Boolean).join(' · ') })) },
    { title: 'Kolegové zapsali kontakt', rows: d.activityFromOthers.map(({ lead, by, channel }) => ({ lead, sub: `${by} · ${channel}` })) },
    { title: 'Dlouho bez kontaktu', rows: d.cold.map(({ lead, last }) => ({ lead, sub: `Naposledy ${formatDate(last)}` })) },
  ].filter((g) => g.rows.length)

  return (
    <section className="card glass digest r" style={{ ['--i' as string]: 2 }} aria-label="Ranní souhrn">
      <div className="head">
        <h2 className="h6">Ranní souhrn</h2>
        <button className="btn g sm" onClick={close}>
          <Icon name="check" />
          Rozumím
        </button>
      </div>
      {d.othersDue > 0 && <p className="b6 digest-note">Kolegové mají na dnešek {plural(d.othersDue, 'krok', 'kroky', 'kroků')}.</p>}
      <div className="digest-groups">
        {groups.map((g) => (
          <div key={g.title}>
            <h3 className="c4">
              {g.title} <span className="mono">{g.rows.length}</span>
            </h3>
            {g.rows.slice(0, 5).map((r) => (
              <LeadRow key={r.lead.id} lead={r.lead} today={today} sub={r.sub} pill={!!r.pill} />
            ))}
          </div>
        ))}
      </div>
      {news.count > 0 && (
        <div className="row-actions digest-news">
          <button className="btn sm" onClick={() => void news.run()}>
            <Icon name="spark" />
            Novinky u {plural(news.count, 'firmy', 'firem', 'firem')}
          </button>
          <span className="c4">Do AI jdou jen názvy firem a IČO.</span>
        </div>
      )}
    </section>
  )
}
