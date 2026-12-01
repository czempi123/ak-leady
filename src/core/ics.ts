/** Událost do kalendáře (Outlook přes .ics, Google přes odkaz). */
export interface CalendarItem {
  uid: string
  title: string
  description?: string
  /** YYYY-MM-DD */
  date: string
  /** HH:MM, výchozí 09:00 */
  time?: string
  minutes?: number
  /** Připomenutí v minutách předem, výchozí 15. */
  alarm?: number
}

const TZ = 'Europe/Prague'

// Středoevropský čas s letním časem (poslední neděle v březnu a říjnu), jak ho chce Outlook.
const VTIMEZONE = [
  'BEGIN:VTIMEZONE',
  `TZID:${TZ}`,
  'BEGIN:DAYLIGHT',
  'TZOFFSETFROM:+0100',
  'TZOFFSETTO:+0200',
  'TZNAME:CEST',
  'DTSTART:19700329T020000',
  'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU',
  'END:DAYLIGHT',
  'BEGIN:STANDARD',
  'TZOFFSETFROM:+0200',
  'TZOFFSETTO:+0100',
  'TZNAME:CET',
  'DTSTART:19701025T030000',
  'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU',
  'END:STANDARD',
  'END:VTIMEZONE',
]

function escapeText(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
}

/** Zalomí řádek na 75 bajtů podle RFC 5545 (nerozdělí znak UTF-8). */
function fold(line: string): string {
  const enc = new TextEncoder()
  if (enc.encode(line).length <= 75) return line
  const parts: string[] = []
  let cur = ''
  let curBytes = 0
  for (const ch of line) {
    const b = enc.encode(ch).length
    const limit = parts.length ? 74 : 75
    if (curBytes + b > limit) {
      parts.push(cur)
      cur = ''
      curBytes = 0
    }
    cur += ch
    curBytes += b
  }
  parts.push(cur)
  return parts.join('\r\n ')
}

/** Místní čas v Praze jako "YYYYMMDDTHHMMSS". */
function local(date: string, time: string, addMinutes = 0): string {
  const [y, m, d] = date.split('-').map(Number)
  const [hh, mm] = time.split(':').map(Number)
  const t = new Date(Date.UTC(y, m - 1, d, hh, mm + addMinutes))
  const p = (n: number) => String(n).padStart(2, '0')
  return `${t.getUTCFullYear()}${p(t.getUTCMonth() + 1)}${p(t.getUTCDate())}T${p(t.getUTCHours())}${p(t.getUTCMinutes())}00`
}

function utcStamp(ts: number): string {
  return new Date(ts).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
}

export function buildIcs(item: CalendarItem, now = Date.now()): string {
  const time = item.time || '09:00'
  const minutes = item.minutes ?? 30
  const alarm = item.alarm ?? 15
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//AK Trinec//Leady//CS',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    ...VTIMEZONE,
    'BEGIN:VEVENT',
    `UID:${item.uid}@ak-leady`,
    `DTSTAMP:${utcStamp(now)}`,
    `DTSTART;TZID=${TZ}:${local(item.date, time)}`,
    `DTEND;TZID=${TZ}:${local(item.date, time, minutes)}`,
    `SUMMARY:${escapeText(item.title)}`,
    ...(item.description ? [`DESCRIPTION:${escapeText(item.description)}`] : []),
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeText(item.title)}`,
    `TRIGGER:-PT${alarm}M`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ]
  return lines.map(fold).join('\r\n') + '\r\n'
}

export function googleCalendarUrl(item: CalendarItem): string {
  const time = item.time || '09:00'
  const q = new URLSearchParams({
    action: 'TEMPLATE',
    text: item.title,
    dates: `${local(item.date, time)}/${local(item.date, time, item.minutes ?? 30)}`,
    ctz: TZ,
  })
  if (item.description) q.set('details', item.description)
  return `https://calendar.google.com/calendar/render?${q.toString()}`
}

export function icsFileName(title: string): string {
  const base = title
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
  return `${base || 'termin'}.ics`
}
