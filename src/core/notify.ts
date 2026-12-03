import type { Cold } from './followup'
import { formatDate } from './leads'
import type { Lead } from './types'

/** Kolik lidí k obnovení kontaktu se v emailu vypíše. */
const COLD_IN_EMAIL = 3

/**
 * Text ranního upozornění pro jednoho uživatele. Null, když nic nemá.
 * Koho oslovit znovu se přidá ke dnešním úkolům; samotné to přijde jen v pondělí, ať email nechodí denně stejný.
 */
export function buildTaskEmail(user: string, leads: Lead[], today: string, appUrl = '', cold: Cold[] = []): { subject: string; body: string } | null {
  const mine = leads
    .filter((l) => l.owner === user && l.next && l.due && l.due <= today)
    .sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : (a.dueTime || '99') < (b.dueTime || '99') ? -1 : 1))
  const monday = new Date(`${today}T12:00:00`).getDay() === 1
  if (!mine.length && !(monday && cold.length)) return null
  const late = mine.filter((l) => l.due < today)
  const now = mine.filter((l) => l.due === today)
  const line = (l: Lead) =>
    `- ${[l.name, l.firm].filter(Boolean).join(', ')}: ${l.next}${l.due < today ? ` (termín ${formatDate(l.due)})` : l.dueTime ? ` (${l.dueTime})` : ''}`
  const body = [
    'Dobrý den,',
    '',
    ...(late.length ? [`Po termínu (${late.length}):`, ...late.map(line), ''] : []),
    ...(now.length ? [`Dnes (${now.length}):`, ...now.map(line), ''] : []),
    ...(cold.length
      ? [
          `Dlouho jste se neozvali (${cold.length}):`,
          ...cold.slice(0, COLD_IN_EMAIL).map((c) => `- ${[c.lead.name, c.lead.firm].filter(Boolean).join(', ')}: naposledy ${formatDate(c.last)}`),
          ...(cold.length > COLD_IN_EMAIL ? [`- a další v aplikaci (Přehled, Ozvat se znovu)`] : []),
          '',
        ]
      : []),
    appUrl ? `Otevřít v telefonu (Wi-Fi kanceláře): ${appUrl}` : 'Podrobnosti najdete v aplikaci AK Leady.',
    '',
    'Tento email posílá aplikace AK Leady. Upozornění vypnete v Nastavení aplikace.',
  ].join('\n')
  const subject = mine.length
    ? `Úkoly na dnešek: ${mine.length}${late.length ? `, z toho ${late.length} po termínu` : ''}`
    : `Ozvat se znovu: ${cold.length}`
  return { subject, body }
}

/** Je čas poslat? `time` je HH:MM, `now` je místní čas. */
export function isTimeToSend(time: string, now: Date): boolean {
  const [h, m] = time.split(':').map(Number)
  if (!Number.isFinite(h) || !Number.isFinite(m)) return false
  return now.getHours() * 60 + now.getMinutes() >= h * 60 + m
}
