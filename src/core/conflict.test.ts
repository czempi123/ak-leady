import { describe, expect, it } from 'vitest'
import { findConflicts, parseParty, sameParty, searchParty } from './conflict'
import type { Lead } from './types'

const base: Lead = {
  id: '', name: '', role: '', firm: '', ico: '', web: '', obor: '', email: '', tel: '', met: '', metDate: '',
  stage: 0, next: '', due: '', dueTime: '', tags: [], counterparties: [], quiet: '', research: '', owner: 'Eva', createdAt: 0, deleted: false,
}
const lead = (p: Partial<Lead>): Lead => ({ ...base, ...p })

describe('Střet zájmů', () => {
  const leads = [
    lead({ id: 'k', firm: 'Kubica Logistics a.s.', ico: '27074358', name: 'Mgr. Tomáš Kubica', stage: 4, counterparties: ['Ocel Třinec a.s., IČO 12345678', 'Jan Dvořák'] }),
    lead({ id: 'l', firm: 'Sikora Stavby s.r.o.', stage: 1, counterparties: ['Beskyd Steel s.r.o.'] }),
  ]

  it('rozpozná protistranu s IČO i bez', () => {
    expect(parseParty('Ocel Třinec a.s., IČO 12345678')).toEqual({ name: 'Ocel Třinec a.s.', ico: '12345678' })
    expect(parseParty('Jan Dvořák')).toEqual({ name: 'Jan Dvořák', ico: '' })
    expect(sameParty({ name: 'Beskyd Steel, s. r. o.', ico: '' }, { name: 'BESKYD STEEL s.r.o.', ico: '' })).toBe(true)
    expect(sameParty({ name: 'Ing. Jan Dvořák', ico: '' }, { name: 'Jan Dvořák', ico: '' })).toBe(true)
    expect(sameParty({ name: 'Ingrid Nová', ico: '' }, { name: 'rid Nová', ico: '' })).toBe(false)
    expect(sameParty({ name: 'Alfa', ico: '11111111' }, { name: 'Alfa', ico: '22222222' })).toBe(false)
  })

  it('nový lead je protistranou našeho klienta (podle IČO)', () => {
    const hits = findConflicts({ parties: [{ name: 'Ocel Třinec, a.s.', ico: '12345678' }], counterparties: [] }, leads)
    expect(hits).toHaveLength(1)
    expect(hits[0]).toMatchObject({ serious: true, reason: 'Je protistranou: Kubica Logistics a.s. – Mgr. Tomáš Kubica, klient' })
  })

  it('protistrana nového leadu je náš klient, osoba i firma', () => {
    const hits = findConflicts({ parties: [{ name: 'Nová firma s.r.o.', ico: '' }], counterparties: ['Kubica Logistics a.s.'] }, leads)
    expect(hits.map((h) => [h.lead.id, h.serious])).toEqual([['k', true]])
    expect(findConflicts({ parties: [{ name: 'Jan Dvořák', ico: '' }], counterparties: [] }, leads)[0].lead.id).toBe('k')
    expect(findConflicts({ parties: [{ name: 'Beskyd Steel s.r.o.', ico: '' }], counterparties: [] }, leads)[0]).toMatchObject({ serious: false })
  })

  it('sám sebe nehlásí a bez shody nic', () => {
    expect(findConflicts({ id: 'k', parties: [{ name: 'Kubica Logistics a.s.', ico: '27074358' }], counterparties: ['Ocel Třinec a.s.'] }, leads)).toEqual([])
    expect(findConflicts({ parties: [{ name: 'Úplně jiná a.s.', ico: '' }], counterparties: ['Někdo Další'] }, leads)).toEqual([])
  })

  it('hledání subjektu v evidenci', () => {
    expect(searchParty({ name: 'ocel trinec', ico: '' }, leads).map((x) => x.where)).toEqual(['Protistrana u: Kubica Logistics a.s. – Mgr. Tomáš Kubica'])
    expect(searchParty({ name: '', ico: '27074358' }, leads).map((x) => x.where)).toEqual(['Náš klient'])
  })
})
