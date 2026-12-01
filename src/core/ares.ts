/** ARES (registr ekonomických subjektů MF ČR), veřejné REST API bez klíče. */

export interface HttpRequest {
  method: 'GET' | 'POST'
  url: string
  headers?: [string, string][]
  body?: string
}
export interface HttpResponse {
  status: number
  body: string
}
export type HttpFn = (req: HttpRequest) => Promise<HttpResponse>

export interface AresSubject {
  ico: string
  firm: string
  address: string
}

const BASE = 'https://ares.gov.cz/ekonomicke-subjekty-v-be/rest/ekonomicke-subjekty'

/** Kontrola IČO (8 číslic, kontrolní součet modulo 11). Odhalí většinu chyb při čtení z fotky. */
export function validIco(ico: string): boolean {
  const d = ico.replace(/\D/g, '').padStart(8, '0')
  if (d.length !== 8 || /^0+$/.test(d)) return false
  let sum = 0
  for (let i = 0; i < 7; i++) sum += Number(d[i]) * (8 - i)
  const mod = sum % 11
  const check = mod === 0 ? 1 : mod === 1 ? 0 : 11 - mod
  return check === Number(d[7])
}

function toSubject(o: Record<string, unknown>): AresSubject | null {
  const ico = typeof o.ico === 'string' ? o.ico : ''
  const firm = typeof o.obchodniJmeno === 'string' ? o.obchodniJmeno : ''
  const sidlo = (o.sidlo ?? {}) as Record<string, unknown>
  const address = typeof sidlo.textovaAdresa === 'string' ? sidlo.textovaAdresa : ''
  return ico && firm ? { ico, firm, address } : null
}

export async function aresByIco(http: HttpFn, ico: string): Promise<AresSubject | null> {
  const d = ico.replace(/\D/g, '').padStart(8, '0')
  if (!validIco(d)) return null
  const res = await http({ method: 'GET', url: `${BASE}/${d}`, headers: [['Accept', 'application/json']] })
  if (res.status === 404) return null
  if (res.status !== 200) throw new Error(`ARES odpověděl ${res.status}`)
  return toSubject(JSON.parse(res.body))
}

export async function aresSearch(http: HttpFn, name: string, limit = 5): Promise<AresSubject[]> {
  const q = name.trim()
  if (q.length < 3) return []
  const res = await http({
    method: 'POST',
    url: `${BASE}/vyhledat`,
    headers: [
      ['Accept', 'application/json'],
      ['Content-Type', 'application/json'],
    ],
    body: JSON.stringify({ obchodniJmeno: q, pocet: limit, start: 0 }),
  })
  if (res.status !== 200) throw new Error(`ARES odpověděl ${res.status}`)
  const data = JSON.parse(res.body) as { ekonomickeSubjekty?: Record<string, unknown>[] }
  return (data.ekonomickeSubjekty ?? []).map(toSubject).filter((s): s is AresSubject => !!s)
}
