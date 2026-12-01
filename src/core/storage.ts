import type { ChangeEvent } from './types'

/**
 * Úložiště deníků. Na O disku je to složka `_data` s podsložkou pro každého uživatele
 * a soubory po měsících (`2026-12.jsonl`, jedna událost na řádek).
 * Uživatel zapisuje výhradně do své podsložky, nikdy do cizí.
 */
export interface JournalStorage {
  /** Přečte všechny události všech uživatelů. Neúplné řádky (rozepsané jiným PC) přeskočí. */
  readAll(): Promise<ChangeEvent[]>
  /** Připíše události na konec deníku daného uživatele. */
  append(user: string, events: ChangeEvent[]): Promise<void>
}

export function journalFileName(ts: number): string {
  const d = new Date(ts)
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}.jsonl`
}

/** Rozdělí události podle měsíčního souboru, do kterého patří. */
export function groupByFile(events: ChangeEvent[]): Map<string, ChangeEvent[]> {
  const out = new Map<string, ChangeEvent[]>()
  for (const e of events) {
    const f = journalFileName(e.ts)
    const list = out.get(f)
    if (list) list.push(e)
    else out.set(f, [e])
  }
  return out
}

export function toLines(events: ChangeEvent[]): string {
  return events.map((e) => JSON.stringify(e)).join('\n') + '\n'
}

export function parseLines(text: string): ChangeEvent[] {
  const out: ChangeEvent[] = []
  for (const line of text.split('\n')) {
    const t = line.trim()
    if (!t) continue
    try {
      const e = JSON.parse(t) as ChangeEvent
      if (e && typeof e.id === 'string' && typeof e.ts === 'number' && e.fields) out.push(e)
    } catch {
      // Řádek, který jiný počítač právě zapisuje; načte se při příští synchronizaci.
    }
  }
  return out
}

/** Bezpečný název složky uživatele (bez diakritiky a lomítek). */
export function userDir(user: string): string {
  return (
    user
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-zA-Z0-9._-]+/g, '_')
      .replace(/^[._]+|[._]+$/g, '')
      .toLowerCase() || 'uzivatel'
  )
}

/** Úložiště v paměti, pro testy. */
export class MemoryStorage implements JournalStorage {
  files = new Map<string, string>()
  failing = false

  async readAll(): Promise<ChangeEvent[]> {
    if (this.failing) throw new Error('Úložiště není dostupné')
    return [...this.files.values()].flatMap(parseLines)
  }

  async append(user: string, events: ChangeEvent[]): Promise<void> {
    if (this.failing) throw new Error('Úložiště není dostupné')
    for (const [file, list] of groupByFile(events)) {
      const key = `${userDir(user)}/${file}`
      this.files.set(key, (this.files.get(key) ?? '') + toLines(list))
    }
  }
}

/** Úložiště v prohlížeči (localStorage) pro vývoj a ukázku bez O disku. */
export class BrowserStorage implements JournalStorage {
  private prefix: string
  constructor(prefix = 'ak-leady:journal:') {
    this.prefix = prefix
  }

  async readAll(): Promise<ChangeEvent[]> {
    const out: ChangeEvent[] = []
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (k?.startsWith(this.prefix)) out.push(...parseLines(localStorage.getItem(k) ?? ''))
    }
    return out
  }

  async append(user: string, events: ChangeEvent[]): Promise<void> {
    for (const [file, list] of groupByFile(events)) {
      const k = `${this.prefix}${userDir(user)}/${file}`
      localStorage.setItem(k, (localStorage.getItem(k) ?? '') + toLines(list))
    }
  }
}
