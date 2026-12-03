import { describe, expect, it } from 'vitest'
import { buildTaskEmail, isTimeToSend } from './notify'
import type { Lead } from './types'

const base: Lead = {
  id: '', name: '', role: '', firm: '', ico: '', web: '', obor: '', email: '', tel: '', met: '', metDate: '',
  stage: 0, next: '', due: '', dueTime: '', tags: [], counterparties: [], quiet: '', research: '', owner: 'Eva', createdAt: 0, deleted: false,
}
const lead = (p: Partial<Lead>): Lead => ({ ...base, ...p })

describe('Ranní upozornění emailem', () => {
  const today = '2026-12-03'
  const leads = [
    lead({ id: '1', name: 'Jan Kubica', firm: 'Kubica a.s.', next: 'Zavolat', due: today, dueTime: '10:00' }),
    lead({ id: '2', name: 'Petra Nováková', next: 'Poslat pozvánku', due: '2026-11-29' }),
    lead({ id: '3', name: 'Zítra', next: 'Oběd', due: '2026-12-04' }),
    lead({ id: '4', name: 'Kolegův', owner: 'Petr', next: 'X', due: today }),
    lead({ id: '5', name: 'Klient', stage: 4, next: 'Kontrola', due: today }),
  ]
  const cold = [1, 2, 3, 4].map((i) => ({ lead: lead({ id: `c${i}`, name: `Studený ${i}`, firm: 'Firma' }), last: '2026-10-01', days: 63 }))

  it('jen moje úkoly na dnešek a po termínu (i u klientů)', () => {
    const m = buildTaskEmail('Eva', leads, today, 'http://192.168.1.20:8787')!
    expect(m.subject).toBe('Úkoly na dnešek: 3, z toho 1 po termínu')
    expect(m.body).toContain('Po termínu (1):\n- Petra Nováková: Poslat pozvánku (termín 29. 11. 2026)')
    expect(m.body).toContain('Dnes (2):\n- Jan Kubica, Kubica a.s.: Zavolat (10:00)\n- Klient: Kontrola')
    expect(m.body).toContain('http://192.168.1.20:8787')
    expect(m.body).not.toMatch(/Zítra|Kolegův/)
  })

  it('koho oslovit znovu: s úkoly vždy, bez úkolů jen v pondělí', () => {
    const m = buildTaskEmail('Eva', leads, today, '', cold)!
    expect(m.body).toContain('Dlouho jste se neozvali (4):\n- Studený 1, Firma: naposledy 1. 10. 2026')
    expect(m.body).toContain('a další v aplikaci')
    expect(m.body).not.toContain('Studený 4')
    expect(buildTaskEmail('Jana', leads, today, '', cold)).toBeNull()
    expect(buildTaskEmail('Jana', leads, '2026-12-07', '', cold)?.subject).toBe('Ozvat se znovu: 4')
  })

  it('bez úkolů nic neposílá', () => {
    expect(buildTaskEmail('Jana', leads, today)).toBeNull()
  })

  it('čas odeslání', () => {
    expect(isTimeToSend('07:30', new Date(2026, 11, 3, 7, 29))).toBe(false)
    expect(isTimeToSend('07:30', new Date(2026, 11, 3, 7, 30))).toBe(true)
    expect(isTimeToSend('x', new Date())).toBe(false)
  })
})
