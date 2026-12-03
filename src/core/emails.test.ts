import { describe, expect, it } from 'vitest'
import { afterSend, buildEmailPrompt, historyText, parseEmailAnswer, isIncoming, mailtoUrl, parseMailDate, parsePastedEmail, TEMPLATES } from './emails'
import type { Lead } from './types'

const lead: Lead = {
  id: 'L', name: 'Ing. Petra Nováková', role: '', firm: 'Beskyd Steel s.r.o.', ico: '', web: '', obor: '', email: 'p.novakova@beskyd.example', tel: '',
  met: 'Raut HK Ostrava', metDate: '', stage: 0, next: '', due: '', dueTime: '', tags: ['M&A', 'ukázka'], counterparties: [], quiet: '', research: '', owner: 'Eva', createdAt: 0, deleted: false,
}

describe('Šablony emailů', () => {
  it('doplní firmu, akci a oblasti, bez štítku ukázka', () => {
    const t = TEMPLATES.find((x) => x.id === 'dekuji')!.build({ lead, user: 'Eva Malá' })
    expect(t.body).toContain('(Raut HK Ostrava)')
    expect(t.body).toContain('ve společnosti Beskyd Steel s.r.o.')
    expect(t.body.endsWith('Eva Malá')).toBe(true)
    const n = TEMPLATES.find((x) => x.id === 'nabidka')!.build({ lead, user: 'Eva' })
    expect(n.body).toContain('v oblasti M&A.')
    expect(n.subject).toBe('Nabídka právních služeb – Beskyd Steel s.r.o.')
  })

  it('po odeslání zapíše historii, další krok a posune stav jen dopředu', () => {
    const t = TEMPLATES.find((x) => x.id === 'nabidka')!
    const r = afterSend(t, lead, 'Nabídka', '2026-12-02')
    expect(r.interaction).toMatchObject({ channel: 'Email', text: 'Odeslán email: Nabídka', date: '2026-12-02' })
    expect(r.update).toEqual({ next: 'Zeptat se na nabídku', due: '2026-12-09', dueTime: '', stage: 3 })
    expect(afterSend(TEMPLATES.find((x) => x.id === 'dekuji')!, { ...lead, stage: 4 }, 'x', '2026-12-02').update).not.toHaveProperty('stage')
  })

  it('mailto s CRLF a zakódovanou diakritikou', () => {
    const u = mailtoUrl('a@b.cz', 'Děkujeme & zdravíme', 'Ř1\nŘ2')
    expect(u.startsWith('mailto:a@b.cz?subject=')).toBe(true)
    expect(decodeURIComponent(u.split('body=')[1])).toBe('Ř1\r\nŘ2')
    expect(u).not.toContain('&zdrav')
  })
})

describe('Vložený email', () => {
  it('česká hlavička z Outlooku', () => {
    const m = parsePastedEmail('\nOd: Petra Nováková <p.novakova@beskyd.example>\nOdesláno: středa 2. prosince 2026 9:12\nKomu: Eva Malá\nPředmět: RE: Nabídka\n\nDobrý den,\nnabídku jsme schválili.')
    expect(m).toMatchObject({ from: 'Petra Nováková <p.novakova@beskyd.example>', subject: 'RE: Nabídka', date: '2026-12-02' })
    expect(m.body).toBe('Dobrý den,\nnabídku jsme schválili.')
    expect(isIncoming(m, lead)).toBe(true)
    expect(historyText(m, true)).toBe('Přijatý email: RE: Nabídka\n\nDobrý den,\nnabídku jsme schválili.')
  })

  it('anglická hlavička a text bez hlaviček', () => {
    const m = parsePastedEmail('From: Eva Malá\nSent: Wednesday, December 2, 2026 9:12 AM\nTo: p.novakova@beskyd.example\nSubject: Offer\n\nHello')
    expect(m.date).toBe('2026-12-02')
    expect(isIncoming(m, lead)).toBe(false)
    const n = parsePastedEmail('Dobrý den,\nděkujeme.')
    expect(n).toMatchObject({ from: '', subject: '', date: '', body: 'Dobrý den,\nděkujeme.' })
  })

  it('různé tvary data', () => {
    expect(parseMailDate('2.12.2026 9:12')).toBe('2026-12-02')
    expect(parseMailDate('Wed, 2 Dec 2026 09:12:00 +0100')).toBe('2026-12-02')
    expect(parseMailDate('pondělí 30. listopadu 2026')).toBe('2026-11-30')
    expect(parseMailDate('nesmysl')).toBe('')
  })
})

describe('Email přes AI', () => {
  it('zadání obsahuje účel, body a údaje o firmě, ne kontakty, historii ani protistrany', () => {
    const p = buildEmailPrompt({
      lead: { ...lead, counterparties: ['Tajná Protistrana a.s.'], tel: '+420 777 111 222', research: 'tajná rešerše' },
      purpose: 'Zaslání nabídky',
      points: 'cena 2 500 Kč/h, audit do konce ledna',
      user: 'Eva Malá',
      reply: 'Dobrý den, pošlete nabídku.',
    })
    expect(p).toContain('Účel emailu: Zaslání nabídky')
    expect(p).toContain('cena 2 500 Kč/h')
    expect(p).toContain('Firma: Beskyd Steel s.r.o.')
    expect(p).toContain('Naše oblasti zájmu: M&A')
    expect(p).toContain('Dobrý den, pošlete nabídku.')
    for (const secret of ['p.novakova@', '777', 'Protistrana', 'tajná rešerše', 'ukázka', 'Z dosavadního']) expect(p).not.toContain(secret)
  })

  it('z historie pošle jen vybrané záznamy, seřazené podle data', () => {
    const ia = (date: string, text: string) => ({ id: date, leadId: 'L', date, channel: 'Schůzka', text, author: 'Eva', createdAt: 0, deleted: false })
    const p = buildEmailPrompt({ lead, purpose: 'Návrh schůzky', points: '', user: 'Eva', history: [ia('2026-12-01', 'Chtějí audit\nsmluv'), ia('2026-11-20', 'První setkání')] })
    expect(p).toContain('Z dosavadního kontaktu (vybrané záznamy):\n- 2026-11-20 Schůzka: První setkání\n- 2026-12-01 Schůzka: Chtějí audit smluv')
  })

  it('přečte odpověď AI v různých tvarech', () => {
    expect(parseEmailAnswer('Předmět: Nabídka\n\nDobrý den,\nposílám.')).toEqual({ subject: 'Nabídka', body: 'Dobrý den,\nposílám.' })
    expect(parseEmailAnswer('Jasně, tady je:\n```\n**Předmět:** Schůzka\n\nText:\nDobrý den\n```')).toEqual({ subject: 'Schůzka', body: 'Dobrý den' })
    expect(parseEmailAnswer('Subject: Hi\nBody text')).toEqual({ subject: 'Hi', body: 'Body text' })
    expect(parseEmailAnswer('Jen text bez předmětu')).toEqual({ subject: '', body: 'Jen text bez předmětu' })
  })
})
