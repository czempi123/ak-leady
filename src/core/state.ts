import type { ChangeEvent, EntityKind, Interaction, Lead } from './types'

interface FieldValue {
  value: unknown
  ts: number
  user: string
  eventId: string
}

type Entity = Record<string, FieldValue>

/** Pořadí dvou zápisů: novější čas vyhrává, při shodě rozhoduje uživatel a id (deterministicky na všech PC). */
function newer(a: Pick<FieldValue, 'ts' | 'user' | 'eventId'>, b: Pick<FieldValue, 'ts' | 'user' | 'eventId'>): boolean {
  if (a.ts !== b.ts) return a.ts > b.ts
  if (a.user !== b.user) return a.user > b.user
  return a.eventId > b.eventId
}

const LEAD_DEFAULTS: Omit<Lead, 'id'> = {
  name: '', role: '', firm: '', ico: '', web: '', obor: '', email: '', tel: '',
  met: '', metDate: '', stage: 0, next: '', due: '', dueTime: '', tags: [], counterparties: [], quiet: '', research: '', owner: '', createdAt: 0, deleted: false,
}

const INTERACTION_DEFAULTS: Omit<Interaction, 'id'> = {
  leadId: '', date: '', channel: 'Telefon', text: '', author: '', createdAt: 0, deleted: false,
}

/**
 * Materializovaný stav složený z událostí. Událost se stejným id se použije jen jednou,
 * takže je bezpečné číst deníky opakovaně.
 */
export class State {
  private seen = new Set<string>()
  private entities: Record<EntityKind, Map<string, Entity>> = { lead: new Map(), interaction: new Map() }

  has(eventId: string): boolean {
    return this.seen.has(eventId)
  }

  get size(): number {
    return this.seen.size
  }

  apply(events: Iterable<ChangeEvent>): number {
    let applied = 0
    for (const e of events) {
      if (this.seen.has(e.id)) continue
      this.seen.add(e.id)
      applied++
      const map = this.entities[e.entity]
      if (!map) continue
      let ent = map.get(e.entityId)
      if (!ent) {
        ent = {}
        map.set(e.entityId, ent)
      }
      const meta = { ts: e.ts, user: e.user, eventId: e.id }
      for (const [k, value] of Object.entries(e.fields)) {
        const cur = ent[k]
        if (!cur || newer(meta, cur)) ent[k] = { value, ...meta }
      }
    }
    return applied
  }

  private materialize<T extends { id: string }>(kind: EntityKind, defaults: Omit<T, 'id'>): T[] {
    const out: T[] = []
    for (const [id, ent] of this.entities[kind]) {
      const obj: Record<string, unknown> = { ...defaults, id }
      for (const [k, fv] of Object.entries(ent)) obj[k] = fv.value
      out.push(obj as T)
    }
    return out
  }

  leads(): Lead[] {
    return this.materialize<Lead>('lead', LEAD_DEFAULTS).filter((l) => !l.deleted)
  }

  interactions(leadId?: string): Interaction[] {
    return this.materialize<Interaction>('interaction', INTERACTION_DEFAULTS)
      .filter((i) => !i.deleted && (!leadId || i.leadId === leadId))
      .sort((a, b) => (a.date === b.date ? b.createdAt - a.createdAt : a.date < b.date ? 1 : -1))
  }
}
