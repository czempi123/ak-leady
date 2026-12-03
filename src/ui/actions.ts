import { dueIn, QUIET_DAYS, reconnectStep, suggestNext, type Suggestion } from '../core/followup'
import { addDays, formatDate } from '../core/leads'
import type { Repo } from '../core/repo'
import type { Lead } from '../core/types'

/** Krok je hotový: zapíše se do historie a rovnou se naplánuje navržený další krok. */
export function completeStep(repo: Repo, lead: Lead, today: string): Suggestion & { due: string } {
  repo.addInteraction({ leadId: lead.id, channel: 'Splněno', text: lead.next, date: today })
  const s = suggestNext(lead.stage)[0]
  const due = dueIn(today, s.days)
  repo.updateLead(lead.id, { next: s.text, due, dueTime: '' })
  return { ...s, due }
}

/** Naplánuje obnovení kontaktu na dnešek. */
export function planReconnect(repo: Repo, lead: Lead, today: string): void {
  repo.updateLead(lead.id, { next: reconnectStep(lead.stage), due: today, dueTime: '' })
}

/** „Teď ne“: připomínání se odloží. */
export function snooze(repo: Repo, lead: Lead, today: string): string {
  const until = addDays(today, QUIET_DAYS)
  repo.updateLead(lead.id, { quiet: until })
  return formatDate(until)
}
