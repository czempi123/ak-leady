import { describe, expect, it } from 'vitest'
import { formatPhone, parseContactText } from './quickadd'

describe('rychlé přidání z textu', () => {
  it('podpis z emailu', () => {
    const d = parseContactText(`S pozdravem

Ing. Petra Nováková, Ph.D.
finanční ředitelka
Beskyd Steel s.r.o.
Hlavní 12, 739 61 Třinec
Tel.: +420 555 123 456
p.novakova@beskydsteel.cz | www.beskydsteel.cz
IČO: 123 45 678`)
    expect(d).toEqual({
      name: 'Ing. Petra Nováková, Ph.D.',
      role: 'finanční ředitelka',
      firm: 'Beskyd Steel s.r.o.',
      ico: '12345678',
      tel: '+420 555 123 456',
      email: 'p.novakova@beskydsteel.cz',
      web: 'www.beskydsteel.cz',
    })
  })

  it('jeden řádek s čárkami', () => {
    const d = parseContactText('Jan Novák, jednatel, Novák Stavby, s.r.o., 777123456, jan@novakstavby.cz')
    expect(d.name).toBe('Jan Novák')
    expect(d.role).toBe('jednatel')
    expect(d.firm).toBe('Novák Stavby, s.r.o.')
    expect(d.tel).toBe('+420 777 123 456')
    expect(d.email).toBe('jan@novakstavby.cz')
    expect(d.web).toBe('novakstavby.cz')
  })

  it('volná pošta nedává web, jen jméno a telefon', () => {
    expect(parseContactText('Pavel Ondruch 602 111 222 pavel.ondruch@seznam.cz')).toEqual({ email: 'pavel.ondruch@seznam.cz', tel: '+420 602 111 222' })
    expect(parseContactText('Pavel Ondruch\n602 111 222')).toEqual({ name: 'Pavel Ondruch', tel: '+420 602 111 222' })
    expect(parseContactText('MUDr. Lucie Holubová - Klinika Holubová s.r.o.')).toEqual({ name: 'MUDr. Lucie Holubová', firm: 'Klinika Holubová s.r.o.' })
  })

  it('polský telefon, PSČ ani IČO se nepletou s telefonem', () => {
    const d = parseContactText('Marek Sikora\nSikora Stavby s.r.o., IČ: 27845123\nTel. +48 601 234 567')
    expect(d).toEqual({ name: 'Marek Sikora', firm: 'Sikora Stavby s.r.o.', ico: '27845123', tel: '+48 601 234 567' })
  })

  it('formát telefonu', () => {
    expect(formatPhone('777123456')).toBe('+420 777 123 456')
    expect(formatPhone('00420 777 123 456')).toBe('+420 777 123 456')
    expect(formatPhone('123')).toBe('123')
  })
})
