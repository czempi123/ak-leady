import { formatDate } from './leads'
import type { Lead } from './types'

/** Text ranního upozornění pro jednoho uživatele. Null, když na dnešek nic nemá. */
export function buildTaskEmail(user: string, leads: Lead[], today: string, appUrl = ''): { subject: string; body: string } | null {
  const mine = leads
    .filter((l) => l.owner === user && l.stage < 4 && l.next && l.due && l.due <= today)
    .sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : (a.dueTime || '99') < (b.dueTime || '99') ? -1 : 1))
  if (!mine.length) return null
  const late = mine.filter((l) => l.due < today)
  const now = mine.filter((l) => l.due === today)
  const line = (l: Lead) =>
    `- ${[l.name, l.firm].filter(Boolean).join(', ')}: ${l.next}${l.due < today ? ` (termín ${formatDate(l.due)})` : l.dueTime ? ` (${l.dueTime})` : ''}`
  const body = [
    'Dobrý den,',
    '',
    ...(late.length ? [`Po termínu (${late.length}):`, ...late.map(line), ''] : []),
    ...(now.length ? [`Dnes (${now.length}):`, ...now.map(line), ''] : []),
    appUrl ? `Otevřít v telefonu (Wi-Fi kanceláře): ${appUrl}` : 'Podrobnosti najdete v aplikaci AK Leady.',
    '',
    'Tento email posílá aplikace AK Leady. Upozornění vypnete v Nastavení aplikace.',
  ].join('\n')
  const subject = `Úkoly na dnešek: ${mine.length}${late.length ? `, z toho ${late.length} po termínu` : ''}`
  return { subject, body }
}

/** Je čas poslat? `time` je HH:MM, `now` je místní čas. */
export function isTimeToSend(time: string, now: Date): boolean {
  const [h, m] = time.split(':').map(Number)
  if (!Number.isFinite(h) || !Number.isFinite(m)) return false
  return now.getHours() * 60 + now.getMinutes() >= h * 60 + m
}
