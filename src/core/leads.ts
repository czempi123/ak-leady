import type { CalendarItem } from './ics'
import type { Lead } from './types'

/** Malá písmena bez diakritiky a nadbytečných mezer. */
export function norm(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

const FIRM_SUFFIX = /\b(s\.?\s?r\.?\s?o\.?|spol\.?|a\.?\s?s\.?|v\.?\s?o\.?\s?s\.?|k\.?\s?s\.?|z\.?\s?s\.?|o\.?\s?p\.?\s?s\.?)$/

export function normFirm(s: string): string {
  return norm(s).replace(/[,.]/g, ' ').replace(/\s+/g, ' ').trim().replace(FIRM_SUFFIX, '').trim()
}

function digits(s: string): string {
  return s.replace(/\D/g, '')
}

export function matchesQuery(l: Lead, q: string): boolean {
  const n = norm(q)
  if (!n) return true
  const hay = norm([l.name, l.firm, l.role, l.obor, l.met, l.email, l.ico, l.tags.join(' ')].join(' '))
  return n.split(' ').every((w) => hay.includes(w))
}

export interface Duplicate {
  lead: Lead
  reason: string
}

/** Najde pravděpodobné duplicity (stejné IČO, email, telefon nebo jméno ve stejné firmě). */
export function findDuplicates(draft: Partial<Lead>, leads: Lead[]): Duplicate[] {
  const out: Duplicate[] = []
  const ico = digits(draft.ico ?? '')
  const email = norm(draft.email ?? '')
  const tel = digits(draft.tel ?? '').slice(-9)
  const name = norm(draft.name ?? '')
  const firm = normFirm(draft.firm ?? '')
  for (const l of leads) {
    if (l.id === draft.id) continue
    let reason = ''
    if (email && norm(l.email) === email) reason = 'Stejný email'
    else if (tel.length === 9 && digits(l.tel).slice(-9) === tel) reason = 'Stejný telefon'
    else if (name && norm(l.name) === name && (!firm || !l.firm || normFirm(l.firm) === firm)) reason = 'Stejné jméno'
    else if (ico.length >= 6 && digits(l.ico) === ico) reason = 'Stejná firma (IČO)'
    if (reason) out.push({ lead: l, reason })
  }
  return out
}

export type DueState = 'none' | 'overdue' | 'today' | 'soon' | 'later'

/** Stav termínu dalšího kroku vůči dnešku (YYYY-MM-DD). */
export function dueState(due: string, today: string): DueState {
  if (!due) return 'none'
  if (due < today) return 'overdue'
  if (due === today) return 'today'
  const diff = (Date.parse(due) - Date.parse(today)) / 86400000
  return diff <= 7 ? 'soon' : 'later'
}

export function todayLocal(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00`)
  d.setDate(d.getDate() + days)
  return todayLocal(d)
}

export function formatDate(date: string): string {
  if (!date) return ''
  const [y, m, d] = date.split('-').map(Number)
  return `${d}. ${m}. ${y}`
}

const TITLE = /^(mgr|ing|judr|bc|mudr|phdr|rndr|dr|doc|prof|ph\.?d|mba|ll\.?m|csc)\.?,?$/i

export function initials(name: string): string {
  const parts = name.split(/\s+/).filter((w) => w && !TITLE.test(w))
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase() || '?'
}

/** Termín dalšího kroku jako událost do kalendáře. */
export function calendarItem(l: Lead, time = l.dueTime, minutes = 30): CalendarItem {
  const who = [l.name, l.firm].filter(Boolean).join(', ')
  return {
    uid: `${l.id}-${l.due}`,
    title: `${l.next}${who ? ` (${who})` : ''}`,
    description: [who, l.tel, l.email].filter(Boolean).join('\n'),
    date: l.due,
    time: time || '09:00',
    minutes,
  }
}

/** Posun o pracovní dny (bez sobot a nedělí, svátky se neřeší). */
export function addWorkdays(date: string, days: number): string {
  let d = date
  let left = days
  while (left > 0) {
    d = addDays(d, 1)
    const wd = new Date(`${d}T12:00:00`).getDay()
    if (wd !== 0 && wd !== 6) left--
  }
  return d
}
