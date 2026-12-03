import { describe, expect, it } from 'vitest'
import { dueIn, reconnectList, stageAfter, suggestNext } from './followup'
import type { Interaction, Lead } from './types'

const base: Lead = {
  id: '', name: '', role: '', firm: '', ico: '', web: '', obor: '', email: '', tel: '', met: '', metDate: '',
  stage: 1, next: '', due: '', dueTime: '', tags: [], counterparties: [], quiet: '', research: '', owner: 'Eva', createdAt: 0, deleted: false,
}
const lead = (p: Partial<Lead>): Lead => ({ ...base, ...p })
const ia = (leadId: string, date: string): Interaction => ({ id: date + leadId, leadId, date, channel: 'Telefon', text: '', author: 'Eva', createdAt: 0, deleted: false })

describe('Ozvat se znovu', () => {
  const today = '2026-12-03'
  const leads = [
    lead({ id: 'a', metDate: '2026-10-01' }),
    lead({ id: 'b', metDate: '2026-06-01' }),
    lead({ id: 'c', metDate: '2026-06-01', next: 'Oběd', due: '2026-12-20' }),
    lead({ id: 'd', metDate: '2026-06-01', quiet: '2027-01-01' }),
    lead({ id: 'e', metDate: '2026-06-01', quiet: '2026-12-01' }),
    lead({ id: 'f', metDate: '2026-06-01', owner: 'Petr' }),
    lead({ id: 'g', stage: 4, metDate: '2026-10-01' }),
    lead({ id: 'h', stage: 4, metDate: '2026-08-01' }),
    lead({ id: 'i', metDate: '2026-06-01' }),
  ]
  const list = reconnectList(leads, [ia('i', '2026-11-20'), ia('a', '2026-09-01')], 'Eva', today)

  it('vybere bez plánu a dlouho bez kontaktu, klienty po 90 dnech, nejdéle první', () => {
    expect(list.map((x) => x.lead.id)).toEqual(['b', 'e', 'h', 'a'])
    expect(list[0]).toMatchObject({ last: '2026-06-01', days: 185 })
    expect(list.find((x) => x.lead.id === 'a')?.last).toBe('2026-10-01')
  })
})

describe('Další krok a stav', () => {
  it('návrh podle stavu a termín v pracovních dnech', () => {
    expect(suggestNext(2)[0].text).toBe('Poslat nabídku')
    expect(dueIn('2026-12-04', 2)).toBe('2026-12-08')
    expect(dueIn('2026-12-04', 14)).toBe('2026-12-18')
  })

  it('stav se po zápisu jen posouvá dopředu', () => {
    expect(stageAfter(0, 'Telefon')).toBe(1)
    expect(stageAfter(1, 'Schůzka')).toBe(2)
    expect(stageAfter(3, 'Telefon')).toBe(3)
    expect(stageAfter(0, 'Setkání')).toBe(0)
    expect(stageAfter(4, 'Oběd')).toBe(4)
  })
})
