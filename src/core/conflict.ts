import { norm, normFirm } from './leads'
import { STAGES, type Lead } from './types'

/** Subjekt pro kontrolu: firma nebo osoba, případně s IČO. */
export interface Party {
  name: string
  ico: string
}

export interface ConflictHit {
  lead: Lead
  /** Proč je to riziko, česky. */
  reason: string
  /** Klient (stav Klient) je vážnější než rozjednaný lead. */
  serious: boolean
}

/** Rozdělí řádek protistrany na název a IČO („Ocel Třinec a.s., IČO 12345678“). */
export function parseParty(line: string): Party {
  const ico = line.match(/\b\d{8}\b/)?.[0] ?? ''
  const name = line
    .replace(/\b(ič|ičo|ic|ico)\s*:?\s*\d{8}\b/gi, '')
    .replace(/\b\d{8}\b/, '')
    .replace(/[,;()\s]+$/g, '')
    .replace(/^[,;\s]+/, '')
    .trim()
  return { name, ico }
}

/** Protistrany zadané v poli (jedna na řádek nebo oddělené středníkem). */
export function parseParties(text: string): string[] {
  return text
    .split(/[\n;]/)
    .map((s) => s.trim())
    .filter(Boolean)
}

/** Shoduje se subjekt? IČO přesně, jinak název firmy bez právní formy nebo jméno osoby. */
export function sameParty(a: Party, b: Party): boolean {
  if (a.ico && b.ico) return a.ico === b.ico
  const fa = normFirm(a.name)
  const fb = normFirm(b.name)
  if (fa.length >= 3 && fa === fb) return true
  // Osoba: stejné jméno bez titulů.
  const person = (s: string) => norm(s).replace(/\b(ing|mgr|mudr|judr|phdr|bc|doc|prof|phd|mba|csc|dis)\b\.?/g, '').replace(/[.,]/g, ' ').replace(/\s+/g, ' ').trim()
  const pa = person(a.name)
  return pa.length >= 5 && pa.includes(' ') && pa === person(b.name)
}

function partiesOf(l: Lead): Party[] {
  const out: Party[] = []
  if (l.firm) out.push({ name: l.firm, ico: l.ico })
  if (l.name) out.push({ name: l.name, ico: '' })
  return out
}

const who = (l: Lead) => [l.firm, l.name].filter(Boolean).join(' – ')
const role = (l: Lead) => (l.stage === 4 ? 'klient' : `lead (${STAGES[l.stage]})`)

/**
 * Kontrola střetu zájmů v evidenci leadů a klientů:
 * 1. kontrolovaný subjekt je protistranou některého leadu nebo klienta,
 * 2. některá z jeho protistran je náš lead nebo klient.
 * Nenahrazuje kontrolu ve spisové evidenci kanceláře.
 */
export function findConflicts(subject: { parties: Party[]; counterparties: string[]; id?: string }, leads: Lead[]): ConflictHit[] {
  const hits: ConflictHit[] = []
  const theirs = subject.counterparties.map(parseParty).filter((p) => p.name || p.ico)
  for (const l of leads) {
    if (l.id === subject.id) continue
    const cp = (l.counterparties ?? []).map(parseParty)
    const asCounter = cp.find((c) => subject.parties.some((p) => sameParty(p, c)))
    if (asCounter) {
      hits.push({ lead: l, reason: `Je protistranou: ${who(l)}, ${role(l)}`, serious: l.stage === 4 })
      continue
    }
    const mine = theirs.find((c) => partiesOf(l).some((p) => sameParty(p, c)))
    if (mine) hits.push({ lead: l, reason: `Protistrana ${mine.name || mine.ico} je náš ${role(l)}`, serious: l.stage === 4 })
  }
  return hits.sort((a, b) => Number(b.serious) - Number(a.serious))
}

/** Rychlé hledání subjektu napříč evidencí: kde všude se vyskytuje (lead, klient, protistrana). */
export function searchParty(q: Party, leads: Lead[]): { lead: Lead; where: string }[] {
  const out: { lead: Lead; where: string }[] = []
  if (!q.name.trim() && !q.ico) return out
  for (const l of leads) {
    if (partiesOf(l).some((p) => sameParty(p, q) || (!!q.ico && p.ico === q.ico))) out.push({ lead: l, where: l.stage === 4 ? 'Náš klient' : `Náš lead, ${STAGES[l.stage]}` })
    const c = (l.counterparties ?? []).map(parseParty).find((p) => sameParty(p, q))
    if (c) out.push({ lead: l, where: `Protistrana u: ${who(l)}` })
  }
  return out
}
