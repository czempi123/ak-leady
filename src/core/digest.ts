import { addDays } from './leads'
import type { Interaction, Lead } from './types'

/** Lead bez kontaktu déle než tolik dní se v souhrnu připomene. */
export const COLD_DAYS = 30
/** Nejvýš tolik firem jde do jednoho zadání pro AI (delší seznam AI zpracuje špatně). */
export const NEWS_LIMIT = 25

export interface Digest {
  /** Moje kroky na dnešek a po termínu (po termínu první). */
  mine: Lead[]
  /** Kroky kolegů na dnešek a po termínu. */
  othersDue: number
  /** Nové leady od kolegů od minulého souhrnu. */
  newFromOthers: Lead[]
  /** Leady, u kterých kolegové od minula zapsali kontakt. */
  activityFromOthers: { lead: Lead; by: string; channel: string }[]
  /** Moje otevřené leady dlouho bez kontaktu (nejstarší první). */
  cold: { lead: Lead; last: string }[]
}

/** Datum posledního kontaktu s leadem (historie, jinak datum setkání). */
export function lastContact(lead: Lead, interactions: Interaction[]): string {
  return interactions.reduce((max, i) => (i.leadId === lead.id && i.date > max ? i.date : max), lead.metDate || '')
}

/**
 * Ranní souhrn pro uživatele. `since` je čas (ms) minulého souhrnu; co kolegové zapsali potom, je nové.
 */
export function buildDigest(leads: Lead[], interactions: Interaction[], user: string, today: string, since: number): Digest {
  const open = leads.filter((l) => l.stage < 4)
  const due = open.filter((l) => l.next && l.due && l.due <= today)
  const mine = due.filter((l) => l.owner === user).sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0))
  const byId = new Map(leads.map((l) => [l.id, l]))
  const activity = new Map<string, { lead: Lead; by: string; channel: string }>()
  for (const i of [...interactions].sort((a, b) => b.createdAt - a.createdAt)) {
    const lead = byId.get(i.leadId)
    if (!lead || i.author === user || i.createdAt <= since || activity.has(lead.id)) continue
    activity.set(lead.id, { lead, by: i.author, channel: i.channel })
  }
  const newFromOthers = leads.filter((l) => l.owner !== user && l.createdAt > since).sort((a, b) => b.createdAt - a.createdAt)
  for (const l of newFromOthers) activity.delete(l.id)
  const limit = addDays(today, -COLD_DAYS)
  const cold = open
    .filter((l) => l.owner === user)
    .map((lead) => ({ lead, last: lastContact(lead, interactions) }))
    .filter((x) => x.last && x.last < limit && !(x.lead.due && x.lead.due > today))
    .sort((a, b) => (a.last < b.last ? -1 : 1))
  return { mine, othersDue: due.length - mine.length, newFromOthers, activityFromOthers: [...activity.values()], cold }
}

/** Je co ukázat? */
export function digestHasNews(d: Digest): boolean {
  return d.mine.length + d.newFromOthers.length + d.activityFromOthers.length + d.cold.length > 0
}

/**
 * Firmy pro kontrolu novinek: jen název a IČO, bez osob a kontaktů.
 * Nejdřív moje leady, pak ostatní; klienti i otevřené leady; každá firma jednou.
 */
export function newsFirms(leads: Lead[], user: string): { firm: string; ico: string }[] {
  const seen = new Set<string>()
  const out: { firm: string; ico: string }[] = []
  const sorted = [...leads].sort((a, b) => Number(b.owner === user) - Number(a.owner === user) || b.stage - a.stage)
  for (const l of sorted) {
    const firm = l.firm.trim()
    const key = l.ico || firm.toLowerCase()
    if (!firm || seen.has(key)) continue
    seen.add(key)
    out.push({ firm, ico: l.ico })
  }
  return out.slice(0, NEWS_LIMIT)
}

/** Zadání pro AI: novinky u firem za poslední týden. Odchází jen název firmy a IČO. */
export function buildNewsPrompt(firms: { firm: string; ico: string }[], days = 7): string {
  return [
    `Jsi asistent advokátní kanceláře v Třinci. Zkontroluj veřejné zdroje (obchodní rejstřík, insolvenční rejstřík, ARES, zprávy, weby firem) a najdi novinky za posledních ${days} dní u těchto firem:`,
    '',
    ...firms.map((f) => `- ${f.firm}${f.ico ? ` (IČO ${f.ico})` : ''}`),
    '',
    'Uveď jen firmy, u kterých se něco stalo: změna statutárů nebo vlastníků, insolvence, exekuce, akvizice, nová provozovna, velká zakázka, spor, dotace, propouštění nebo nábor.',
    'U každé firmy: co se stalo, datum, zdroj (odkaz) a jednou větou, jakou právní pomoc to může znamenat.',
    'Odpověz česky a stručně. Když u firmy nic nového není, vynech ji. Co nevíš jistě, označ.',
  ].join('\n')
}
