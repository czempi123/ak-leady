import { leadFacts, type AiContextKey } from './ai'
import { addDays } from './leads'
import type { Interaction, Lead, Stage } from './types'

/** Šablona emailu. Texty jsou v množném čísle za kancelář, aby nezáleželo na rodu odesílatele. */
export interface EmailTemplate {
  id: string
  name: string
  build: (c: { lead: Lead; user: string }) => { subject: string; body: string }
  /** Navržený další krok po odeslání. */
  next?: { text: string; days: number }
  /** Posune stav spolupráce aspoň na tuto hodnotu. */
  stage?: Stage
}

const sign = (user: string) => `S pozdravem\n\n${user}`
const areas = (lead: Lead) => lead.tags.filter((t) => t !== 'ukázka')

export const TEMPLATES: EmailTemplate[] = [
  {
    id: 'dekuji',
    name: 'Poděkování za setkání',
    build: ({ lead, user }) => ({
      subject: 'Děkujeme za setkání',
      body: [
        'Dobrý den,',
        '',
        `děkuji za příjemné setkání${lead.met ? ` (${lead.met})` : ''} a za rozhovor.`,
        `Pokud budete chtít probrat právní otázky, které${lead.firm ? ` ve společnosti ${lead.firm}` : ''} řešíte, rádi se s Vámi sejdeme u Vás nebo u nás v kanceláři. Stačí odpovědět na tento email nebo zavolat.`,
        '',
        sign(user),
      ].join('\n'),
    }),
    next: { text: 'Ozvat se, jestli mají zájem o schůzku', days: 7 },
    stage: 1,
  },
  {
    id: 'schuzka',
    name: 'Návrh schůzky',
    build: ({ lead, user }) => ({
      subject: 'Návrh schůzky',
      body: [
        'Dobrý den,',
        '',
        `navazuji na naši poslední komunikaci. Navrhujeme krátkou schůzku, na které bychom probrali ${areas(lead).length ? areas(lead).join(', ') : 'Vaše potřeby'}.`,
        'Hodil by se Vám některý z těchto termínů: [termín 1], [termín 2]? Případně navrhněte termín, který Vám vyhovuje.',
        '',
        sign(user),
      ].join('\n'),
    }),
    next: { text: 'Potvrdit termín schůzky', days: 3 },
    stage: 1,
  },
  {
    id: 'nabidka',
    name: 'Zaslání nabídky',
    build: ({ lead, user }) => ({
      subject: `Nabídka právních služeb${lead.firm ? ` – ${lead.firm}` : ''}`,
      body: [
        'Dobrý den,',
        '',
        `v návaznosti na naši schůzku Vám zasílám nabídku právních služeb${areas(lead).length ? ` v oblasti ${areas(lead).join(', ')}` : ''}. Najdete ji v příloze.`,
        'Pokud budete mít jakékoliv dotazy, rádi je zodpovíme.',
        '',
        sign(user),
      ].join('\n'),
    }),
    next: { text: 'Zeptat se na nabídku', days: 7 },
    stage: 3,
  },
  {
    id: 'pripominka',
    name: 'Připomenutí',
    build: ({ user }) => ({
      subject: 'Navazuji na předchozí email',
      body: [
        'Dobrý den,',
        '',
        'dovoluji si navázat na předchozí email. Pokud je pro Vás téma stále aktuální, rádi se domluvíme na dalším postupu. Pokud ne, děkuji za krátkou informaci.',
        '',
        sign(user),
      ].join('\n'),
    }),
    next: { text: 'Ozvat se znovu', days: 14 },
  },
  {
    id: 'pozvanka',
    name: 'Pozvánka na akci',
    build: ({ user }) => ({
      subject: 'Pozvánka: [název akce]',
      body: [
        'Dobrý den,',
        '',
        'dovolte, abychom Vás pozvali na [název akce], která se koná [datum a čas] v [místo].',
        'Téma: [téma]. Účast je zdarma, stačí odpovědět na tento email.',
        '',
        sign(user),
      ].join('\n'),
    }),
    next: { text: 'Ověřit účast na akci', days: 7 },
  },
  {
    id: 'vlastni',
    name: 'Vlastní text',
    build: ({ user }) => ({ subject: '', body: ['Dobrý den,', '', '', '', sign(user)].join('\n') }),
  },
]

/** Co AI k emailu dostane: firma, obor, osoba, štítky, setkání a stav. Kontakty ani protistrany ne; z historie jen záznamy, které uživatel zaškrtne. */
export const EMAIL_AI_CONTEXT: Partial<Record<AiContextKey, boolean>> = { firma: true, obor: true, osoba: true, stitky: true, setkani: true, stav: true }

/**
 * Zadání pro AI uživatele: napsat email podle účelu a bodů, které uživatel sám zadal.
 * `reply` je email protistrany, na který odpovídáme (vloží ho uživatel vědomě).
 */
export function buildEmailPrompt(o: { lead: Lead; purpose: string; points: string; user: string; reply?: string; history?: Interaction[] }): string {
  const facts = leadFacts(o.lead, EMAIL_AI_CONTEXT)
  const reply = o.reply?.trim()
  return [
    'Jsi asistent advokátní kanceláře v Třinci. Napiš email (potenciálnímu) klientovi.',
    '',
    `Účel emailu: ${o.purpose}`,
    ...facts,
    `Odesílatel: ${o.user}`,
    '',
    'Co musí email obsahovat:',
    o.points.trim() || '(nic dalšího, drž se účelu)',
    ...(o.history?.length
      ? ['', 'Z dosavadního kontaktu (vybrané záznamy):', ...[...o.history].sort((a, b) => (a.date < b.date ? -1 : 1)).map((i) => `- ${i.date} ${i.channel}: ${i.text.replace(/\s+/g, ' ').slice(0, 600)}`)]
      : []),
    ...(reply ? ['', 'Odpovídáme na tento email:', '"""', reply, '"""'] : []),
    '',
    'Pravidla: česky, vykání, věcně a zdvořile, nejvýše 150 slov. Bez reklamních superlativů a slibů výsledku (advokátní etika).',
    'Nic si nevymýšlej. Co nevíš (termín, cena, název přílohy), dej do [hranatých závorek]. Podepiš se jménem odesílatele.',
    'Odpověz přesně v tomto tvaru a nic dalšího nepiš:',
    'Předmět: …',
    '',
    'text emailu',
  ].join('\n')
}

/** Rozebere odpověď AI („Předmět: …“ a text). Snese ```bloky```, tučné písmo i anglické Subject. */
export function parseEmailAnswer(text: string): { subject: string; body: string } {
  const t = text
    .replace(/```[a-z]*\n?/gi, '')
    .replace(/\*\*/g, '')
    .replace(/\r\n?/g, '\n')
    .trim()
  const m = t.match(/^\s*(?:předmět|predmet|subject)\s*:\s*(.*)$/im)
  if (!m || m.index === undefined) return { subject: '', body: t }
  const after = t.slice(m.index + m[0].length).replace(/^\s*(?:text(?: emailu)?|body)\s*:\s*$/im, '')
  return { subject: m[1].trim(), body: after.replace(/^\n+/, '').trim() }
}

/** Odkaz mailto: pro výchozí poštovní program (Outlook). */
export function mailtoUrl(to: string, subject: string, body: string): string {
  const q = [subject && `subject=${encodeURIComponent(subject)}`, body && `body=${encodeURIComponent(body.replace(/\r?\n/g, '\r\n'))}`].filter(Boolean)
  return `mailto:${encodeURIComponent(to.trim()).replace(/%40/g, '@')}${q.length ? `?${q.join('&')}` : ''}`
}

/** Delší odkazy mailto některé verze Outlooku a Windows oříznou. */
export const MAILTO_LIMIT = 1900

/** Co se po odeslání zapíše k leadu. */
export function afterSend(t: EmailTemplate, lead: Lead, subject: string, today: string) {
  return {
    interaction: { leadId: lead.id, channel: 'Email', date: today, text: `Odeslán email: ${subject || t.name}` },
    update: {
      ...(t.next ? { next: t.next.text, due: addDays(today, t.next.days), dueTime: '' } : {}),
      ...(t.stage !== undefined && lead.stage < t.stage ? { stage: t.stage } : {}),
    },
  }
}

// ---------- vložený email ----------

export interface PastedEmail {
  from: string
  to: string
  subject: string
  /** YYYY-MM-DD, prázdné když hlavička chybí. */
  date: string
  body: string
}

const HEADERS: Record<string, keyof Omit<PastedEmail, 'body'>> = {
  od: 'from', from: 'from',
  komu: 'to', to: 'to',
  predmet: 'subject', subject: 'subject',
  odeslano: 'date', sent: 'date', date: 'date', datum: 'date',
}
const MONTHS_CS = ['ledna', 'února', 'března', 'dubna', 'května', 'června', 'července', 'srpna', 'září', 'října', 'listopadu', 'prosince']
const MONTHS_EN = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']

const strip = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const ymd = (y: number, m: number, d: number) =>
  y > 1990 && m >= 1 && m <= 12 && d >= 1 && d <= 31 ? `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` : ''

/** Datum z hlavičky Outlooku (česky i anglicky) nebo z ISO tvaru. */
export function parseMailDate(s: string): string {
  let m = s.match(/(\d{4})-(\d{2})-(\d{2})/)
  if (m) return ymd(+m[1], +m[2], +m[3])
  m = s.match(/(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})/)
  if (m) return ymd(+m[3], +m[2], +m[1])
  const t = strip(s)
  m = t.match(/(\d{1,2})\.\s*([a-z]+)\s+(\d{4})/)
  if (m) {
    const i = MONTHS_CS.map(strip).indexOf(m[2])
    if (i >= 0) return ymd(+m[3], i + 1, +m[1])
  }
  m = t.match(/([a-z]+)\s+(\d{1,2}),?\s+(\d{4})/)
  if (m && MONTHS_EN.includes(m[1])) return ymd(+m[3], MONTHS_EN.indexOf(m[1]) + 1, +m[2])
  m = t.match(/(\d{1,2})\s+([a-z]+)\s+(\d{4})/)
  if (m && MONTHS_EN.some((x) => x.startsWith(m![2].slice(0, 3)))) return ymd(+m[3], MONTHS_EN.findIndex((x) => x.startsWith(m![2].slice(0, 3))) + 1, +m[1])
  return ''
}

/**
 * Rozebere email zkopírovaný z Outlooku (hlavičky Od/Odesláno/Komu/Předmět, jak je Outlook
 * vkládá při přeposlání, nebo anglické From/Sent/To/Subject). Bez hlaviček je celý text tělem.
 */
export function parsePastedEmail(text: string): PastedEmail {
  const out: PastedEmail = { from: '', to: '', subject: '', date: '', body: '' }
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  let i = 0
  while (i < lines.length && !lines[i].trim()) i++
  let found = 0
  for (; i < lines.length; i++) {
    const m = lines[i].match(/^\s*([^:]{1,20}):\s*(.*)$/)
    const key = m && HEADERS[strip(m[1]).replace(/\s+/g, '')]
    if (!m || !key) break
    found++
    if (!out[key]) out[key] = key === 'date' ? parseMailDate(m[2]) : m[2].trim()
  }
  out.body = (found ? lines.slice(i) : lines).join('\n').trim()
  return out
}

/** Je email od leadu (přijatý), nebo od nás? */
export function isIncoming(mail: PastedEmail, lead: Lead): boolean {
  const e = lead.email.trim().toLowerCase()
  if (e && mail.from.toLowerCase().includes(e)) return true
  if (e && mail.to.toLowerCase().includes(e)) return false
  return !!mail.from && !!lead.name && strip(mail.from).includes(strip(lead.name.split(/\s+/).pop() ?? ''))
}

/** Text do historie: kdo, předmět a začátek těla (max ~1500 znaků). */
export function historyText(mail: PastedEmail, incoming: boolean): string {
  const head = `${incoming ? 'Přijatý' : 'Odeslaný'} email${mail.subject ? `: ${mail.subject}` : ''}`
  const body = mail.body.length > 1500 ? `${mail.body.slice(0, 1500).trimEnd()} …` : mail.body
  return body ? `${head}\n\n${body}` : head
}
