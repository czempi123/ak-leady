import { addDays, addWorkdays } from './leads'
import type { Interaction, Lead, Stage } from './types'

/** Otevřený lead bez kontaktu déle než tolik dní se nabídne k obnovení kontaktu. */
export const COLD_DAYS = 30
/** Klient bez kontaktu déle než tolik dní. */
export const CLIENT_COLD_DAYS = 90
/** „Teď ne“ odloží připomínání o tolik dní. */
export const QUIET_DAYS = 60

export interface Suggestion {
  text: string
  /** Za kolik dní. Do týdne pracovní dny, jinak kalendářní. */
  days: number
}

/** Navržené další kroky podle stavu spolupráce, první je výchozí. */
const NEXT: Record<Stage, Suggestion[]> = {
  0: [{ text: 'Zavolat a domluvit schůzku', days: 2 }, { text: 'Poslat email s představením kanceláře', days: 1 }],
  1: [{ text: 'Domluvit schůzku', days: 3 }, { text: 'Připomenout se', days: 14 }],
  2: [{ text: 'Poslat nabídku', days: 3 }, { text: 'Poslat shrnutí schůzky', days: 1 }],
  3: [{ text: 'Zeptat se, jak se rozhodli o nabídce', days: 7 }, { text: 'Připomenout nabídku', days: 14 }],
  4: [{ text: 'Zeptat se klienta, jak se daří', days: 90 }, { text: 'Pozvat na akci kanceláře', days: 30 }],
}

export function suggestNext(stage: Stage): Suggestion[] {
  return NEXT[stage] ?? NEXT[0]
}

export function dueIn(today: string, days: number): string {
  return days < 7 ? addWorkdays(today, days) : addDays(today, days)
}

/** Stav po zápisu kontaktu: hovor nebo email znamená „Kontaktován“, schůzka nebo oběd „Schůzka“. Nikdy nejde zpět. */
export function stageAfter(stage: Stage, channel: string): Stage {
  const min = channel === 'Schůzka' || channel === 'Oběd' ? 2 : ['Telefon', 'Email', 'LinkedIn'].includes(channel) ? 1 : 0
  return Math.max(stage, min) as Stage
}

/** Text kroku pro obnovení kontaktu. */
export function reconnectStep(stage: Stage): string {
  return ['Ozvat se a domluvit schůzku', 'Připomenout se', 'Navázat na schůzku', 'Zeptat se, jak se rozhodli o nabídce', 'Zeptat se klienta, jak se daří'][stage]
}

/** Datum posledního kontaktu s leadem (historie, jinak datum setkání, jinak založení). */
export function lastContact(lead: Lead, interactions: Interaction[]): string {
  const created = lead.createdAt ? new Date(lead.createdAt).toISOString().slice(0, 10) : ''
  return interactions.reduce((max, i) => (i.leadId === lead.id && i.date > max ? i.date : max), lead.metDate || created)
}

export interface Cold {
  lead: Lead
  last: string
  days: number
}

/**
 * Koho oslovit znovu: moje leady a klienti bez naplánovaného kroku a bez kontaktu déle než 30 (klienti 90) dní.
 * Odložené přes „Teď ne“ se neukážou. Nejdéle neoslovení první.
 */
export function reconnectList(leads: Lead[], interactions: Interaction[], user: string, today: string): Cold[] {
  const t = Date.parse(today)
  return leads
    .filter((l) => !l.deleted && (l.owner === user || !l.owner) && !l.next && !(l.quiet && l.quiet > today))
    .map((lead) => {
      const last = lastContact(lead, interactions)
      return { lead, last, days: last ? Math.round((t - Date.parse(last)) / 86_400_000) : 0 }
    })
    .filter((x) => x.last && x.days > (x.lead.stage === 4 ? CLIENT_COLD_DAYS : COLD_DAYS))
    .sort((a, b) => b.days - a.days)
}
