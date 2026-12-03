/** Stav spolupráce s leadem (index do STAGES). */
export const STAGES = ['Nový kontakt', 'Kontaktován', 'Schůzka', 'Nabídka', 'Klient'] as const
export type Stage = 0 | 1 | 2 | 3 | 4

export const CHANNELS = ['Setkání', 'Telefon', 'Email', 'Schůzka', 'Oběd', 'LinkedIn', 'Splněno'] as const

export interface Lead {
  id: string
  name: string
  role: string
  firm: string
  ico: string
  web: string
  obor: string
  email: string
  tel: string
  /** Kde jsme se potkali (akce, doporučení). */
  met: string
  /** Datum setkání, YYYY-MM-DD. */
  metDate: string
  stage: Stage
  /** Další krok. */
  next: string
  /** Termín dalšího kroku, YYYY-MM-DD. */
  due: string
  /** Čas dalšího kroku, HH:MM (nepovinné). */
  dueTime: string
  tags: string[]
  /** Výsledek AI rešerše vložený uživatelem. */
  research: string
  /** Protistrany (jedna na řádek, případně s IČO) pro kontrolu střetu zájmů. Nikdy se neposílají do AI. */
  counterparties: string[]
  /** Do tohoto data (YYYY-MM-DD) nenabízet „Ozvat se znovu“. */
  quiet: string
  /** Kdo z kanceláře lead vlastní. */
  owner: string
  createdAt: number
  deleted: boolean
}

export interface Interaction {
  id: string
  leadId: string
  /** YYYY-MM-DD */
  date: string
  channel: string
  text: string
  author: string
  createdAt: number
  deleted: boolean
}

export type EntityKind = 'lead' | 'interaction'

/**
 * Jedna změna v deníku. Každý uživatel zapisuje jen do vlastního deníku,
 * stav se skládá ze všech deníků (poslední zápis vyhrává po jednotlivých polích).
 */
export interface ChangeEvent {
  id: string
  /** Čas vzniku v ms od epochy. */
  ts: number
  user: string
  entity: EntityKind
  entityId: string
  fields: Record<string, unknown>
}
