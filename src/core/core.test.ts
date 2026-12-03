import { describe, expect, it } from 'vitest'
import { buildIcs, googleCalendarUrl } from './ics'
import { dueState, findDuplicates, matchesQuery } from './leads'
import { MemoryKV, Repo } from './repo'
import { State } from './state'
import { MemoryStorage, parseLines, userDir } from './storage'
import type { ChangeEvent } from './types'

function clock(start = Date.UTC(2026, 11, 1, 9)) {
  let t = start
  return { now: () => t, tick: (ms = 1000) => (t += ms) }
}

let seq = 0
const ids = () => `id${++seq}`

describe('State', () => {
  const ev = (id: string, ts: number, user: string, fields: Record<string, unknown>): ChangeEvent => ({
    id, ts, user, entity: 'lead', entityId: 'L1', fields,
  })

  it('novější zápis vyhrává po jednotlivých polích', () => {
    const s = new State()
    s.apply([ev('a', 1, 'eva', { name: 'Jan', stage: 1 }), ev('b', 2, 'petr', { stage: 2 })])
    expect(s.leads()[0]).toMatchObject({ name: 'Jan', stage: 2 })
  })

  it('výsledek nezávisí na pořadí čtení deníků', () => {
    const a = [ev('a', 5, 'eva', { stage: 3 }), ev('b', 5, 'petr', { stage: 1 }), ev('c', 4, 'adam', { stage: 4 })]
    const s1 = new State()
    s1.apply(a)
    const s2 = new State()
    s2.apply([...a].reverse())
    expect(s1.leads()).toEqual(s2.leads())
    expect(s1.leads()[0].stage).toBe(1) // shoda času: rozhodne uživatel (petr > eva)
  })

  it('stejnou událost použije jen jednou a smazané skryje', () => {
    const s = new State()
    expect(s.apply([ev('a', 1, 'eva', { name: 'X' }), ev('a', 1, 'eva', { name: 'X' })])).toBe(1)
    s.apply([ev('d', 2, 'eva', { deleted: true })])
    expect(s.leads()).toHaveLength(0)
  })
})

describe('storage', () => {
  it('přeskočí rozepsaný řádek', () => {
    const good = JSON.stringify({ id: 'a', ts: 1, user: 'u', entity: 'lead', entityId: 'x', fields: {} })
    expect(parseLines(`${good}\n{"id":"b","ts":`)).toHaveLength(1)
  })

  it('název složky bez diakritiky', () => {
    expect(userDir('Vojtěch Czempka')).toBe('vojtech_czempka')
    expect(userDir('../..')).toBe('uzivatel') // žádné cesty mimo složku
    expect(userDir('')).toBe('uzivatel')
  })

  it('zapisuje do měsíčních souborů uživatele', async () => {
    const st = new MemoryStorage()
    const base = { user: 'eva', entity: 'lead' as const, entityId: 'x', fields: {} }
    await st.append('Eva', [
      { ...base, id: 'a', ts: Date.UTC(2026, 10, 30) },
      { ...base, id: 'b', ts: Date.UTC(2026, 11, 1) },
    ])
    expect([...st.files.keys()].sort()).toEqual(['eva/2026-11.jsonl', 'eva/2026-12.jsonl'])
  })
})

describe('Repo', () => {
  it('dva uživatelé se sejdou přes sdílený disk', async () => {
    const disk = new MemoryStorage()
    const c = clock()
    const eva = new Repo(disk, 'Eva', new MemoryKV(), { now: c.now, newId: ids })
    const petr = new Repo(disk, 'Petr', new MemoryKV(), { now: c.now, newId: ids })

    const id = eva.createLead({ name: 'Jana Nováková', firm: 'Alfa s.r.o.' })
    expect(eva.pendingCount).toBe(1)
    await eva.sync()
    expect(eva.pendingCount).toBe(0)

    await petr.sync()
    expect(petr.lead(id)?.name).toBe('Jana Nováková')

    c.tick()
    petr.updateLead(id, { stage: 2 })
    petr.addInteraction({ leadId: id, channel: 'Telefon', text: 'Domluvena schůzka' })
    await petr.sync()
    await eva.sync()
    expect(eva.lead(id)?.stage).toBe(2)
    expect(eva.interactions(id)).toHaveLength(1)
    expect(eva.interactions(id)[0].author).toBe('Petr')
  })

  it('bez O disku drží změny ve frontě a odešle je později', async () => {
    const disk = new MemoryStorage()
    const kv = new MemoryKV()
    const c = clock()
    const r = new Repo(disk, 'Eva', kv, { now: c.now, newId: ids })
    disk.failing = true
    r.createLead({ name: 'Offline' })
    await r.sync()
    expect(r.status).toBe('offline')
    expect(r.pendingCount).toBe(1)

    // Restart aplikace: změna přežije v cache.
    const r2 = new Repo(disk, 'Eva', kv, { now: c.now, newId: ids })
    expect(r2.leads().map((l) => l.name)).toEqual(['Offline'])
    expect(r2.pendingCount).toBe(1)

    disk.failing = false
    await r2.sync()
    expect(r2.status).toBe('ok')
    expect(r2.pendingCount).toBe(0)
    expect(await disk.readAll()).toHaveLength(1)
  })

  it('opakovaná synchronizace nic nezdvojí', async () => {
    const disk = new MemoryStorage()
    const r = new Repo(disk, 'Eva', new MemoryKV(), { newId: ids })
    r.createLead({ name: 'A' })
    await Promise.all([r.sync(), r.sync()])
    await r.sync()
    expect(await disk.readAll()).toHaveLength(1)
    expect(r.leads()).toHaveLength(1)
  })

  it('rychlé změny za sebou se nepřebijí', () => {
    const r = new Repo(new MemoryStorage(), 'Eva', new MemoryKV(), { now: () => 1000, newId: ids })
    const id = r.createLead({ stage: 0 })
    r.updateLead(id, { stage: 1 })
    r.updateLead(id, { stage: 2 })
    expect(r.lead(id)?.stage).toBe(2)
  })
})

describe('leady', () => {
  const lead = (o: Record<string, unknown>) =>
    ({ id: 'x', name: '', role: '', firm: '', ico: '', web: '', obor: '', email: '', tel: '', met: '', metDate: '',
      stage: 0, next: '', due: '', dueTime: '', tags: [], counterparties: [], quiet: '', research: '', owner: '', createdAt: 0, deleted: false, ...o }) as never

  it('hledá bez diakritiky', () => {
    expect(matchesQuery(lead({ name: 'Jiří Šťastný', firm: 'Třinecké železárny' }), 'trinecke stastny')).toBe(true)
  })

  it('pozná duplicitu podle telefonu a jména ve firmě', () => {
    const all = [lead({ id: 'a', name: 'Jan Novák', firm: 'Alfa s.r.o.', tel: '+420 603 123 456' })]
    expect(findDuplicates({ tel: '603123456' }, all)[0]?.reason).toBe('Stejný telefon')
    expect(findDuplicates({ name: 'jan novak', firm: 'ALFA, s. r. o.' }, all)[0]?.reason).toBe('Stejné jméno')
    expect(findDuplicates({ name: 'Jan Novák', firm: 'Beta a.s.' }, all)).toHaveLength(0)
  })

  it('termíny', () => {
    expect(dueState('2026-11-30', '2026-12-01')).toBe('overdue')
    expect(dueState('2026-12-01', '2026-12-01')).toBe('today')
    expect(dueState('2026-12-05', '2026-12-01')).toBe('soon')
  })
})

describe('kalendář', () => {
  const item = { uid: 'L1', title: 'Zavolat: Jana Nováková, Alfa s.r.o.', date: '2026-12-05', time: '10:30' }

  it('ics má časové pásmo Prahy a připomenutí', () => {
    const ics = buildIcs(item, Date.UTC(2026, 11, 1))
    expect(ics).toContain('BEGIN:VTIMEZONE')
    expect(ics).toContain('DTSTART;TZID=Europe/Prague:20261205T103000')
    expect(ics).toContain('DTEND;TZID=Europe/Prague:20261205T110000')
    expect(ics).toContain('TRIGGER:-PT15M')
    expect(ics).toContain('SUMMARY:Zavolat: Jana Nováková\\, Alfa s.r.o.')
    for (const line of ics.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75)
  })

  it('odkaz do Google kalendáře', () => {
    const url = new URL(googleCalendarUrl(item))
    expect(url.searchParams.get('dates')).toBe('20261205T103000/20261205T110000')
    expect(url.searchParams.get('ctz')).toBe('Europe/Prague')
  })
})

describe('AI rešerše', () => {
  it('posílá jen vybrané údaje, nikdy kontakty ani poznámky', async () => {
    const { buildResearchPrompt } = await import('./ai')
    const l = {
      id: 'x', name: 'Jana Nováková', role: 'Jednatelka', firm: 'Alfa s.r.o.', ico: '12345678', web: 'alfa.cz', obor: 'IT',
      email: 'jana@alfa.cz', tel: '+420 603 000 000', met: 'Ples', metDate: '', stage: 2, next: 'Tajný další krok', due: '',
      dueTime: '', tags: ['GDPR'], counterparties: ['Tajná Protistrana a.s.'], quiet: '', research: 'stará rešerše', owner: 'Eva', createdAt: 0, deleted: false,
    } as const
    const all = buildResearchPrompt({ ...l, tags: [...l.tags], counterparties: [...l.counterparties] }, { firma: true, obor: true, osoba: true, stitky: true, setkani: true, stav: true })
    expect(all).toContain('IČO: 12345678')
    expect(all).toContain('Stav spolupráce: Schůzka')
    for (const secret of ['jana@alfa.cz', '603', 'Tajný', 'stará rešerše', 'Eva', 'Protistrana']) expect(all).not.toContain(secret)
    const min = buildResearchPrompt({ ...l, tags: [...l.tags], counterparties: [...l.counterparties] }, { firma: true })
    expect(min).not.toContain('Jana')
    expect(min).not.toContain('Ples')
  })
})

describe('iniciály', () => {
  it('vynechá tituly, ale ne začátek jména', async () => {
    const { initials } = await import('./leads')
    expect(initials('Ing. Petra Nováková, Ph.D.')).toBe('PN')
    expect(initials('Drahomíra Kubicová')).toBe('DK')
    expect(initials('')).toBe('?')
  })
})

describe('sken vizitek', () => {
  it('přečte pole vizitek z odpovědi AI', async () => {
    const { parseScanResponse } = await import('./scan')
    const answer = 'Tady jsou údaje:\n```json\n[{"name":"Ing. Martin Szotkowski","role":"obchodní ředitel","firm":"Třinecká automatizace s.r.o.","ico":"045 12 378","tel":"+420 555 818 202"},{"jméno":"Jana Nová","Company":"Beta a.s.","phone":"603 111 222"},{"poznámka":"nic"}]\n```'
    const r = parseScanResponse(answer)
    expect(r).toHaveLength(2)
    expect(r[0]).toMatchObject({ name: 'Ing. Martin Szotkowski', ico: '04512378', tel: '+420 555 818 202' })
    expect(r[1]).toMatchObject({ name: 'Jana Nová', firm: 'Beta a.s.', tel: '603 111 222' })
  })

  it('zvládne jeden objekt bez bloku i vCard', async () => {
    const { parseScanResponse } = await import('./scan')
    expect(parseScanResponse('{"name":"A B","email":"a@b.cz"}')).toEqual([{ name: 'A B', email: 'a@b.cz' }])
    const vcf = 'BEGIN:VCARD\nVERSION:3.0\nFN:Petr Malý\nORG:Gama s.r.o.;Obchod\nTEL;TYPE=CELL:+420 777 000 111\nEND:VCARD'
    expect(parseScanResponse(vcf)).toEqual([{ name: 'Petr Malý', firm: 'Gama s.r.o.', tel: '+420 777 000 111' }])
    expect(parseScanResponse('Nevidím žádnou vizitku.')).toEqual([])
  })
})

describe('ARES', () => {
  it('kontrolní součet IČO', async () => {
    const { validIco } = await import('./ares')
    expect(validIco('00006947')).toBe(true) // Ministerstvo financí
    expect(validIco('27074358')).toBe(true)
    expect(validIco('27074359')).toBe(false)
    expect(validIco('123')).toBe(false)
  })

  it('dohledá firmu podle IČO a názvu', async () => {
    const { aresByIco, aresSearch } = await import('./ares')
    const calls: string[] = []
    const http = async (req: { method: string; url: string; body?: string }) => {
      calls.push(`${req.method} ${req.url}`)
      if (req.url.endsWith('/00006947'))
        return { status: 200, body: JSON.stringify({ ico: '00006947', obchodniJmeno: 'Ministerstvo financí', sidlo: { textovaAdresa: 'Letenská 525/15, Praha 1' } }) }
      if (req.url.endsWith('/vyhledat'))
        return { status: 200, body: JSON.stringify({ pocetCelkem: 1, ekonomickeSubjekty: [{ ico: '27074358', obchodniJmeno: 'Alfa s.r.o.', sidlo: {} }] }) }
      return { status: 404, body: '' }
    }
    expect(await aresByIco(http, '6947')).toEqual({ ico: '00006947', firm: 'Ministerstvo financí', address: 'Letenská 525/15, Praha 1' })
    expect(await aresByIco(http, '11111111')).toBeNull() // neplatné IČO se ani neposílá
    expect(await aresSearch(http, 'Alfa')).toEqual([{ ico: '27074358', firm: 'Alfa s.r.o.', address: '' }])
    expect(calls).toHaveLength(2)
  })
})

describe('ukázková data', () => {
  it('vloží a zase odstraní jen ukázková data', async () => {
    const { insertSamples, deleteLeads, SAMPLE_TAG } = await import('./sample')
    const r = new Repo(new MemoryStorage(), 'Eva', new MemoryKV(), { newId: ids })
    const mine = r.createLead({ name: 'Skutečný klient' })
    const n = insertSamples(r, '2026-12-01')
    expect(r.leads()).toHaveLength(n + 1)
    expect(r.leads().filter((l) => l.tags.includes(SAMPLE_TAG))).toHaveLength(n)
    expect(r.interactions().length).toBeGreaterThan(n)
    const { reconnectList } = await import('./followup')
    expect(reconnectList(r.leads(), r.interactions(), 'Eva', '2026-12-01').map((x) => x.lead.firm)).toEqual(['Byrtus Reality s.r.o.', 'Kantor Energo s.r.o.'])
    expect(deleteLeads(r, true)).toBe(n)
    expect(r.leads().map((l) => l.id)).toEqual([mine])
    expect(r.interactions()).toHaveLength(0)
    expect(deleteLeads(r, false)).toBe(1)
    expect(r.leads()).toHaveLength(0)
  })
})
