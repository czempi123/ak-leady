import { State } from './state'
import type { JournalStorage } from './storage'
import type { ChangeEvent, EntityKind, Interaction, Lead } from './types'

/** Jednoduché klíč-hodnota úložiště pro lokální cache (localStorage, v testech Map). */
export interface KeyValue {
  get(key: string): string | null
  set(key: string, value: string): void
}

export type SyncStatus = 'idle' | 'syncing' | 'ok' | 'offline'

export interface RepoOptions {
  now?: () => number
  newId?: () => string
  cacheKey?: string
}

const defaultId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`

/**
 * Práce s daty pro jednoho uživatele.
 * Každá změna se okamžitě projeví lokálně, uloží do cache a čeká ve frontě,
 * dokud ji synchronizace nezapíše do deníku na O disku.
 */
export class Repo {
  readonly user: string
  status: SyncStatus = 'idle'
  lastSync = 0
  lastError = ''

  private storage: JournalStorage
  private cache: KeyValue
  private state = new State()
  private known: ChangeEvent[] = []
  private pending: ChangeEvent[] = []
  private listeners = new Set<() => void>()
  private now: () => number
  private newId: () => string
  private cacheKey: string
  private syncing: Promise<void> | null = null
  private lastTs = 0

  constructor(storage: JournalStorage, user: string, cache: KeyValue, opts: RepoOptions = {}) {
    this.storage = storage
    this.user = user
    this.cache = cache
    this.now = opts.now ?? Date.now
    this.newId = opts.newId ?? defaultId
    this.cacheKey = opts.cacheKey ?? 'ak-leady:cache'
    this.loadCache()
  }

  // ---------- čtení ----------

  leads(): Lead[] {
    return this.state.leads()
  }

  lead(id: string): Lead | undefined {
    return this.state.leads().find((l) => l.id === id)
  }

  interactions(leadId?: string): Interaction[] {
    return this.state.interactions(leadId)
  }

  get pendingCount(): number {
    return this.pending.length
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  // ---------- zápis ----------

  createLead(fields: Partial<Omit<Lead, 'id' | 'createdAt' | 'deleted'>>): string {
    const id = this.newId()
    this.record('lead', id, { owner: this.user, ...fields, createdAt: this.now() })
    return id
  }

  updateLead(id: string, fields: Partial<Omit<Lead, 'id' | 'createdAt'>>): void {
    this.record('lead', id, fields)
  }

  deleteLead(id: string): void {
    this.record('lead', id, { deleted: true })
  }

  addInteraction(fields: Pick<Interaction, 'leadId'> & Partial<Omit<Interaction, 'id' | 'createdAt' | 'deleted'>>): string {
    const id = this.newId()
    this.record('interaction', id, {
      date: new Date(this.now()).toISOString().slice(0, 10),
      author: this.user,
      ...fields,
      createdAt: this.now(),
    })
    return id
  }

  deleteInteraction(id: string): void {
    this.record('interaction', id, { deleted: true })
  }

  private record(entity: EntityKind, entityId: string, fields: Record<string, unknown>): void {
    // Čas monotónně roste i při rychlých změnách za sebou, aby pozdější zápis vždy vyhrál.
    const ts = Math.max(this.now(), this.lastTs + 1)
    this.lastTs = ts
    const e: ChangeEvent = { id: this.newId(), ts, user: this.user, entity, entityId, fields }
    this.state.apply([e])
    this.known.push(e)
    this.pending.push(e)
    this.saveCache()
    this.emit()
  }

  // ---------- synchronizace ----------

  /** Zapíše čekající změny na O disk a načte změny ostatních. Souběžná volání se spojí. */
  sync(): Promise<void> {
    if (!this.syncing) {
      this.syncing = this.doSync().finally(() => {
        this.syncing = null
      })
    }
    return this.syncing
  }

  private async doSync(): Promise<void> {
    this.status = 'syncing'
    this.emit()
    try {
      if (this.pending.length) {
        const batch = this.pending.slice()
        await this.storage.append(this.user, batch)
        const sent = new Set(batch.map((e) => e.id))
        this.pending = this.pending.filter((e) => !sent.has(e.id))
      }
      const all = await this.storage.readAll()
      const fresh = all.filter((e) => !this.state.has(e.id))
      if (fresh.length) {
        this.state.apply(fresh)
        this.known.push(...fresh)
        for (const e of fresh) if (e.ts > this.lastTs) this.lastTs = e.ts
      }
      this.status = 'ok'
      this.lastSync = this.now()
      this.lastError = ''
    } catch (err) {
      this.status = 'offline'
      this.lastError = err instanceof Error ? err.message : String(err)
    }
    this.saveCache()
    this.emit()
  }

  // ---------- cache ----------

  private loadCache(): void {
    try {
      const raw = this.cache.get(this.cacheKey)
      if (!raw) return
      const data = JSON.parse(raw) as { known?: ChangeEvent[]; pending?: ChangeEvent[]; lastSync?: number }
      this.known = data.known ?? []
      this.pending = data.pending ?? []
      this.lastSync = data.lastSync ?? 0
      this.state.apply(this.known)
      for (const e of this.known) if (e.ts > this.lastTs) this.lastTs = e.ts
    } catch {
      // Poškozená cache: začneme načisto, data jsou na O disku.
      this.known = []
      this.pending = []
    }
  }

  private saveCache(): void {
    try {
      this.cache.set(this.cacheKey, JSON.stringify({ known: this.known, pending: this.pending, lastSync: this.lastSync }))
    } catch {
      // Plná cache není důvod k pádu; změny jsou v paměti a odejdou při synchronizaci.
    }
  }

  private emit(): void {
    for (const fn of this.listeners) fn()
  }
}

/** Cache v localStorage prohlížeče / WebView. */
export const localStorageKV: KeyValue = {
  get: (k) => localStorage.getItem(k),
  set: (k, v) => localStorage.setItem(k, v),
}

export class MemoryKV implements KeyValue {
  data = new Map<string, string>()
  get(k: string) {
    return this.data.get(k) ?? null
  }
  set(k: string, v: string) {
    this.data.set(k, v)
  }
}
