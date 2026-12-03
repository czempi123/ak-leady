import { describe, expect, it } from 'vitest'
import { buildDigest, buildNewsPrompt, newsFirms } from './digest'
import type { Interaction, Lead } from './types'

const base: Lead = {
  id: '', name: '', role: '', firm: '', ico: '', web: '', obor: '', email: 'x@y.cz', tel: '+420 1', met: '', metDate: '',
  stage: 0, next: '', due: '', dueTime: '', tags: [], counterparties: [], quiet: '', research: '', owner: 'Eva', createdAt: 0, deleted: false,
}
const lead = (p: Partial<Lead>): Lead => ({ ...base, ...p })
const ia = (p: Partial<Interaction>): Interaction => ({ id: Math.random().toString(), leadId: '', date: '', channel: 'Telefon', text: '', author: 'Eva', createdAt: 0, deleted: false, ...p })

describe('Ranní souhrn', () => {
  const today = '2026-12-02'
  const since = 1000
  const leads = [
    lead({ id: 'a', name: 'Po termínu', next: 'Zavolat', due: '2026-11-30' }),
    lead({ id: 'b', name: 'Dnes', next: 'Email', due: today }),
    lead({ id: 'c', name: 'Petrův dnes', owner: 'Petr', next: 'Email', due: today, createdAt: 10 }),
    lead({ id: 'd', name: 'Nový od Petra', owner: 'Petr', createdAt: 2000 }),
    lead({ id: 'e', name: 'Studený', metDate: '2026-09-01' }),
    lead({ id: 'f', name: 'Studený s plánem', metDate: '2026-09-01', next: 'Oběd', due: '2026-12-10' }),
    lead({ id: 'g', name: 'Klient', stage: 4, next: 'Kontrola', due: '2026-11-01', metDate: '2026-01-01' }),
  ]
  const interactions = [
    ia({ leadId: 'c', author: 'Petr', createdAt: 1500, channel: 'Schůzka', date: '2026-12-01' }),
    ia({ leadId: 'c', author: 'Petr', createdAt: 500, date: '2026-11-01' }),
    ia({ leadId: 'b', author: 'Eva', createdAt: 1600, date: '2026-12-01' }),
    ia({ leadId: 'd', author: 'Petr', createdAt: 2100, date: '2026-12-01' }),
  ]
  const d = buildDigest(leads, interactions, 'Eva', today, since)

  it('moje kroky na dnešek a po termínu, nejstarší první, i u klientů', () => {
    expect(d.mine.map((l) => l.id)).toEqual(['g', 'a', 'b'])
    expect(d.othersDue).toBe(1)
  })

  it('novinky od kolegů od minula, bez vlastních zápisů a bez duplicit', () => {
    expect(d.newFromOthers.map((l) => l.id)).toEqual(['d'])
    expect(d.activityFromOthers).toEqual([{ lead: leads[2], by: 'Petr', channel: 'Schůzka' }])
  })

  it('studené leady: jen moje otevřené bez kontaktu 30 dní a bez plánovaného kroku', () => {
    expect(d.cold.map((x) => x.lead.id)).toEqual(['e'])
    expect(d.cold[0].last).toBe('2026-09-01')
  })
})

describe('Novinky firem', () => {
  it('posílá jen názvy firem a IČO, každou firmu jednou, moje první', () => {
    const firms = newsFirms(
      [
        lead({ id: '1', firm: 'Alfa s.r.o.', owner: 'Petr', name: 'Tajné Jméno' }),
        lead({ id: '2', firm: 'Beta a.s.', ico: '27074358' }),
        lead({ id: '3', firm: 'Beta a.s.', ico: '27074358' }),
        lead({ id: '4', firm: '' }),
      ],
      'Eva',
    )
    expect(firms).toEqual([{ firm: 'Beta a.s.', ico: '27074358' }, { firm: 'Alfa s.r.o.', ico: '' }])
    const p = buildNewsPrompt(firms)
    expect(p).toContain('Beta a.s. (IČO 27074358)')
    expect(p).not.toMatch(/Tajné|x@y\.cz|\+420/)
  })
})
