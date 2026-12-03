import type { CardDraft } from './scan'

/**
 * Rychlé přidání: z volného textu (podpis z emailu, text vizitky, „Jan Novák, Firma s.r.o., 777 123 456“)
 * vytáhne jméno, pozici, firmu, IČO, email, telefon a web. Běží jen v aplikaci, nic se nikam neposílá.
 */

const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/
const PHONE = /(?:\+|00)\s?\d{2,3}(?:[\s/.-]?\d){9}|(?<![\d])\d{3}[\s/.-]?\d{3}[\s/.-]?\d{3}(?![\d])/
const ICO = /\bI[ČC]O?\s*:?\s*(\d[\d ]{6,9}\d)\b/i
const WEB = /\b(?:https?:\/\/)?(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:cz|sk|pl|com|eu|net|org|de|at|info|biz|io|example)(?:\/[^\s,;]*)?/i
const FIRM = /\b(s\.\s?r\.\s?o\.?|spol\.\s?s\s?r\.\s?o\.?|a\.\s?s\.?|v\.\s?o\.\s?s\.?|k\.\s?s\.?|z\.\s?s\.?|o\.\s?p\.\s?s\.?|z\.\s?ú\.?|sp\.\s?z\s?o\.\s?o\.?|gmbh|ltd\.?|inc\.?|družstvo|nadace|spolek|advokátní kancelář|obec|město|statutární město)(?=$|[\s,;)])/i
const ROLE =
  /(?<!\p{L})(jednatel\p{L}*|ředitel\p{L}*|reditel\p{L}*|manažer\p{L}*|manager|vedoucí|majitel\p{L}*|předsed\p{L}*|místopředsed\p{L}*|člen\p{L}* představenstva|prokurist\p{L}*|partner\p{L}*|společník|ceo|cfo|cto|coo|head|director|owner|founder|zakladatel\p{L}*|specialist\p{L}*|referent\p{L}*|asistent\p{L}*|obchodní\p{L}*|nákup\p{L}*|personalist\p{L}*|hr(?!\p{L})|účetní|ekonom\p{L}*|starost\p{L}*|advokát\p{L}*|koncipient\p{L}*|konzultant\p{L}*|poradce|architekt\p{L}*|projektant\p{L}*|technik|mistr|primář\p{L}*|lékař\p{L}*)/iu
const NOISE = /^(s pozdravem|s přáním|děkuji|dekuji|díky|diky|hezký den|pěkný den|best regards|kind regards|regards|zdravím|mějte se|tel\.?|mob\.?|e-?mail|web|www|fax)[\s,.!:]*$/i
const TITLE = /^(mgr|ing|judr|bc|mudr|mvdr|phdr|rndr|paeddr|dr|doc|prof|ph\.?d|mba|ll\.?m|csc|dis|arch)\.?,?$/i
const FREEMAIL = /@(gmail|seznam|email|centrum|volny|post|atlas|outlook|hotmail|live|yahoo|icloud|me|tiscali|quick|wp|o2|onet|interia)\./i

/** Telefon ve tvaru +420 777 123 456. */
export function formatPhone(raw: string): string {
  const d = raw.replace(/\D/g, '').replace(/^00/, '')
  const n = d.slice(-9)
  const cc = d.length === 9 ? '420' : d.slice(0, -9)
  if (d.length >= 9 && d.length <= 12) return `+${cc} ${n.slice(0, 3)} ${n.slice(3, 6)} ${n.slice(6)}`
  return raw.trim()
}

function looksLikeName(s: string): boolean {
  if (/[\d@/:]/.test(s) || s.length > 60) return false
  const words = s.replace(/,/g, ' ').split(/\s+/).filter(Boolean)
  const core = words.filter((w) => !TITLE.test(w))
  if (core.length < 2 || core.length > 4) return false
  return core.every((w) => /^\p{Lu}[\p{Ll}'-]+\.?$/u.test(w) || /^\p{Lu}{2,}$/u.test(w))
}

/** Rozdělí text na kousky: řádky, a v jednom řádku i čárky, svislítka a středníky (ne čárku před právní formou). */
function pieces(text: string): string[] {
  return text
    .split(/\r?\n/)
    .flatMap((line) => line.split(/\s*[|;•·]\s*|\s+[–-]\s+|,\s*(?!\s*(?:s\.\s?r\.|a\.\s?s\.|spol\.|v\.\s?o\.|k\.\s?s\.|z\.\s?s\.|ph\.?\s?d|mba|csc|dis\b))/i))
    .map((p) => p.replace(/^[>\s*_-]+|[\s*_]+$/g, '').trim())
    .filter(Boolean)
}

export function parseContactText(text: string): CardDraft {
  const d: CardDraft = {}
  const all = text.trim()
  if (!all) return d
  const email = all.match(EMAIL)?.[0]
  if (email) d.email = email
  const ico = all.match(ICO)?.[1]
  if (ico) d.ico = ico.replace(/\D/g, '')
  const withoutIco = all.replace(ICO, ' ')
  const tel = withoutIco.replace(EMAIL, ' ').match(PHONE)?.[0]
  if (tel) d.tel = formatPhone(tel)
  const web = withoutIco.replace(new RegExp(EMAIL.source, 'g'), ' ').match(WEB)?.[0]
  if (web) d.web = web.replace(/^https?:\/\//, '').replace(/\/$/, '')
  else if (email && !FREEMAIL.test(email)) d.web = email.split('@')[1]

  for (const p of pieces(all)) {
    if (NOISE.test(p)) continue
    // Řádky s kontaktem (Tel.: …, email, web) už jsou zpracované.
    const bare = p.replace(/^(tel|mob|mobil|telefon|phone|e-?mail|web|www|ič|ičo|dič|fax)\.?\s*:?\s*/i, '')
    if (EMAIL.test(bare) || ICO.test(p) || /^DI[ČC]/i.test(p) || (PHONE.test(bare) && bare.replace(PHONE, '').replace(/\W/g, '').length < 3)) continue
    if (WEB.test(bare) && bare.replace(WEB, '').trim().length < 3) continue
    if (!d.firm && FIRM.test(p)) {
      d.firm = p
      continue
    }
    if (!d.name && looksLikeName(p)) {
      d.name = p.replace(/\s+/g, ' ')
      continue
    }
    if (!d.role && ROLE.test(p) && p.length <= 60 && !/\d/.test(p)) {
      d.role = p
      continue
    }
  }
  // Firma bez právní formy: kousek hned za jménem/pozicí, pokud nic jiného nezbylo, se nehádá.
  return d
}

/** Má název právní formu (s.r.o., a.s. …)? Takový název má smysl hledat v ARES. */
export const hasLegalForm = (firm: string) => FIRM.test(firm)
