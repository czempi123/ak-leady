import type { Lead } from './types'

/** Údaje přečtené z vizitky. */
export type CardDraft = Partial<Pick<Lead, 'name' | 'role' | 'firm' | 'ico' | 'email' | 'tel' | 'web' | 'obor'>> & {
  /** Adresa z vizitky nebo z ARES, jen pro kontrolu. */
  address?: string
}

/** Zadání pro AI uživatele. Odpověď se vloží zpět do aplikace. */
export const SCAN_PROMPT = [
  'Na přiložených fotkách jsou vizitky (jedna nebo více). Přečti z každé vizitky údaje.',
  'Odpověz pouze blokem ```json s polem objektů, jeden objekt na vizitku, bez dalšího textu.',
  'Klíče: "name" (jméno včetně titulů), "role" (pozice), "firm" (firma včetně právní formy), "ico" (IČO, jen pokud je na vizitce),',
  '"email", "tel" (telefon ve tvaru +420 123 456 789), "web", "address" (adresa), "obor" (obor firmy, pokud je zřejmý).',
  'Co na vizitce není, vynech. Nic si nedomýšlej.',
].join('\n')

const KEYS: Record<string, keyof CardDraft> = {
  name: 'name', jmeno: 'name', fullname: 'name', full_name: 'name',
  role: 'role', title: 'role', position: 'role', pozice: 'role', funkce: 'role',
  firm: 'firm', company: 'firm', firma: 'firm', organization: 'firm', organisation: 'firm', spolecnost: 'firm',
  ico: 'ico', ic: 'ico', company_id: 'ico',
  email: 'email', mail: 'email', 'e-mail': 'email',
  tel: 'tel', phone: 'tel', telefon: 'tel', mobile: 'tel', mobil: 'tel',
  web: 'web', website: 'web', url: 'web', www: 'web',
  address: 'address', adresa: 'address',
  obor: 'obor', industry: 'obor',
}

function normKey(k: string): string {
  return k.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, '_')
}

function toDraft(o: Record<string, unknown>): CardDraft | null {
  const d: CardDraft = {}
  for (const [k, v] of Object.entries(o)) {
    const key = KEYS[normKey(k)]
    if (!key || v == null) continue
    const val = Array.isArray(v) ? v.filter(Boolean).join(', ') : String(v).trim()
    if (val && !d[key]) d[key] = val
  }
  if (d.ico) d.ico = d.ico.replace(/\D/g, '')
  return d.name || d.firm || d.email ? d : null
}

/** Najde v textu JSON (blok ```json, pole nebo objekt). */
function extractJson(text: string): unknown {
  const fenced = [...text.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)].map((m) => m[1])
  const candidates = [...fenced, text]
  for (const c of candidates) {
    const t = c.trim()
    for (const [open, close] of [['[', ']'], ['{', '}']] as const) {
      const a = t.indexOf(open)
      const b = t.lastIndexOf(close)
      if (a >= 0 && b > a) {
        try {
          return JSON.parse(t.slice(a, b + 1))
        } catch {
          /* zkusíme další */
        }
      }
    }
  }
  return null
}

/** Přečte vCard (BEGIN:VCARD), kdyby AI nebo telefon vrátily ten. */
function parseVCards(text: string): CardDraft[] {
  const out: CardDraft[] = []
  for (const block of text.split(/BEGIN:VCARD/i).slice(1)) {
    const d: CardDraft = {}
    for (const raw of block.split(/\r?\n/)) {
      const [k, ...rest] = raw.split(':')
      const v = rest.join(':').trim()
      const key = k.split(';')[0].toUpperCase()
      if (!v) continue
      if (key === 'FN') d.name = v
      else if (key === 'TITLE') d.role = v
      else if (key === 'ORG') d.firm = v.split(';')[0]
      else if (key === 'EMAIL' && !d.email) d.email = v
      else if (key === 'TEL' && !d.tel) d.tel = v
      else if (key === 'URL') d.web = v
      else if (key === 'ADR') d.address = v.split(';').filter(Boolean).join(', ')
    }
    if (d.name || d.firm) out.push(d)
  }
  return out
}

/** Převede odpověď AI na seznam vizitek. */
export function parseScanResponse(text: string): CardDraft[] {
  const json = extractJson(text)
  const list = Array.isArray(json)
    ? json
    : json && typeof json === 'object'
      ? Array.isArray((json as Record<string, unknown>).cards)
        ? ((json as Record<string, unknown>).cards as unknown[])
        : [json]
      : []
  const drafts = list
    .filter((x): x is Record<string, unknown> => !!x && typeof x === 'object')
    .map(toDraft)
    .filter((d): d is CardDraft => !!d)
  return drafts.length ? drafts : parseVCards(text)
}
