import { STAGES, type Lead } from './types'

/** Co z leadu smí odejít do AI. Poznámky, historie kontaktu ani kontaktní údaje osoby sem nepatří. */
export const AI_CONTEXT = [
  ['firma', 'Firma, IČO, web'],
  ['obor', 'Obor'],
  ['osoba', 'Jméno a pozice'],
  ['stitky', 'Štítky zájmu'],
  ['setkani', 'Kde jsme se potkali'],
  ['stav', 'Stav spolupráce'],
] as const

export type AiContextKey = (typeof AI_CONTEXT)[number][0]

export const AI_PROVIDERS = [
  { id: 'chatgpt', name: 'ChatGPT', url: (q: string) => `https://chatgpt.com/?q=${encodeURIComponent(q)}` },
  { id: 'claude', name: 'Claude', url: (q: string) => `https://claude.ai/new?q=${encodeURIComponent(q)}` },
  { id: 'gemini', name: 'Gemini', url: () => 'https://gemini.google.com/app' },
  { id: 'mistral', name: 'Mistral Le Chat', url: (q: string) => `https://chat.mistral.ai/chat?q=${encodeURIComponent(q)}` },
  { id: 'other', name: 'Jiná AI (jen zkopírovat)', url: null },
] as const

export type AiProviderId = (typeof AI_PROVIDERS)[number]['id']

/** Údaje leadu povolené pro AI podle výběru. Kontakty, poznámky, historie ani protistrany sem nepatří. */
export function leadFacts(lead: Lead, ctx: Partial<Record<AiContextKey, boolean>>): string[] {
  const facts: string[] = []
  if (ctx.firma) {
    if (lead.firm) facts.push(`Firma: ${lead.firm}`)
    if (lead.ico) facts.push(`IČO: ${lead.ico}`)
    if (lead.web) facts.push(`Web: ${lead.web}`)
  }
  if (ctx.obor && lead.obor) facts.push(`Obor: ${lead.obor}`)
  if (ctx.osoba && lead.name) facts.push(`Osoba: ${lead.name}${lead.role ? `, ${lead.role}` : ''}`)
  if (ctx.stitky && lead.tags.length) facts.push(`Naše oblasti zájmu: ${lead.tags.filter((t) => t !== 'ukázka').join(', ')}`)
  if (ctx.setkani && lead.met) facts.push(`Kde jsme se potkali: ${lead.met}`)
  if (ctx.stav) facts.push(`Stav spolupráce: ${STAGES[lead.stage]}`)
  return facts
}

export function buildResearchPrompt(lead: Lead, ctx: Partial<Record<AiContextKey, boolean>>): string {
  const facts = leadFacts(lead, ctx)
  return [
    'Jsi asistent advokátní kanceláře v Třinci. Připrav stručnou rešerši potenciálního klienta z veřejných zdrojů (ARES, obchodní rejstřík, web firmy, zprávy).',
    '',
    ...facts,
    '',
    'Odpověz česky, v bodech, nejvýše 10 řádků:',
    '1. Čím se firma zabývá, velikost, vlastníci a statutáři.',
    '2. Důležité změny a novinky za posledních 12 měsíců.',
    '3. Pravděpodobné právní potřeby, se kterými můžeme pomoci.',
    '4. Na co navázat při příštím kontaktu.',
    'U každého faktu uveď zdroj. Co nevíš jistě, označ.',
  ].join('\n')
}
