import { invoke } from '@tauri-apps/api/core'
import type { HttpFn, HttpResponse } from './core/ares'
import type { NetDiagnosis } from './core/netcheck'
import { buildIcs, icsFileName, type CalendarItem } from './core/ics'
import { BrowserStorage, groupByFile, parseLines, toLines, userDir, type JournalStorage } from './core/storage'
import type { ChangeEvent } from './core/types'

/** Běží aplikace jako desktopová (Tauri), nebo v prohlížeči? */
export const isDesktop = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window

/**
 * desktop: aplikace na PC s O diskem. bridge: prohlížeč (mobil) připojený přes most kanceláře.
 * browser: zkušební režim, data jen v prohlížeči.
 */
export type Mode = 'desktop' | 'bridge' | 'browser'
let mode: Mode = isDesktop ? 'desktop' : 'browser'
export const getMode = (): Mode => mode

/** Zjistí, jestli stránku obsluhuje most kanceláře. Volá se jednou před vykreslením. */
export async function detectMode(): Promise<Mode> {
  if (isDesktop) return mode
  try {
    const res = await fetch('api/ping', { cache: 'no-store' })
    if (res.headers.get('X-AK-Leady') === '1') mode = 'bridge'
  } catch {
    /* žádný most, zkušební režim */
  }
  return mode
}

async function bridgeFetch(pin: string, path: string, body?: unknown): Promise<Response> {
  const res = await fetch(path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'X-Pin': pin, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: 'no-store',
  })
  if (!res.ok) {
    const msg = ((await res.json().catch(() => ({}))) as { error?: string }).error
    throw new Error(msg ?? `Most odpověděl ${res.status}`)
  }
  return res
}

/** Ověří PIN mostu. Vrací text chyby, nebo prázdný řetězec. */
export async function checkBridgePin(pin: string): Promise<string> {
  try {
    await bridgeFetch(pin, 'api/ping')
    return ''
  } catch (e) {
    return e instanceof Error ? e.message : 'Most není dostupný'
  }
}

/** Deníky na O disku přes most kanceláře (mobil na Wi-Fi kanceláře). */
export class BridgeStorage implements JournalStorage {
  private pin: string
  constructor(pin: string) {
    this.pin = pin
  }

  async readAll(): Promise<ChangeEvent[]> {
    const texts = (await (await bridgeFetch(this.pin, 'api/journal')).json()) as string[]
    return texts.flatMap(parseLines)
  }

  async append(user: string, events: ChangeEvent[]): Promise<void> {
    for (const [file, list] of groupByFile(events)) {
      await bridgeFetch(this.pin, 'api/append', { userDir: userDir(user), file, text: toLines(list) })
    }
  }
}

/** Deníky na O disku přes desktopovou část (Rust). */
export class DesktopStorage implements JournalStorage {
  private base: string
  private first = true

  constructor(base: string) {
    this.base = base
  }

  async readAll(): Promise<ChangeEvent[]> {
    // Desktopová část vrací jen soubory změněné od minulého čtení; poprvé vše.
    const texts = await invoke<string[]>('journal_read', { base: this.base, full: this.first })
    this.first = false
    return texts.flatMap(parseLines)
  }

  async append(user: string, events: ChangeEvent[]): Promise<void> {
    for (const [file, list] of groupByFile(events)) {
      await invoke('journal_append', { base: this.base, userDir: userDir(user), file, text: toLines(list) })
    }
  }
}

export interface Settings {
  user: string
  dataDir: string
  /** PIN mostu kanceláře (jen v mobilu připojeném přes most). */
  pin?: string
}

const SETTINGS_KEY = 'ak-leady:settings'

export function loadSettings(): Settings | null {
  try {
    const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? 'null') as Settings | null
    return s?.user ? s : null
  } catch {
    return null
  }
}

export function saveSettings(s: Settings): void {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(s))
}

export async function defaultSettings(): Promise<Settings> {
  if (!isDesktop) return { user: '', dataDir: '' }
  const [dataDir, user] = await Promise.all([invoke<string>('default_data_dir'), invoke<string>('os_user')])
  return { user, dataDir }
}

export function createStorage(s: Settings): JournalStorage {
  if (mode === 'desktop') return new DesktopStorage(s.dataDir)
  if (mode === 'bridge') return new BridgeStorage(s.pin ?? '')
  return new BrowserStorage()
}

export function cacheKey(s: Settings): string {
  return `ak-leady:cache:${userDir(s.user)}:${mode === 'bridge' ? 'most' : s.dataDir}`
}

/** Nastavení mostu na desktopu (uložené jen na tomto PC). */
export interface BridgeConfig {
  on: boolean
  pin: string
  port: number
}
const BRIDGE_KEY = 'ak-leady:bridge'

export function loadBridgeConfig(): BridgeConfig {
  try {
    const c = JSON.parse(localStorage.getItem(BRIDGE_KEY) ?? 'null') as BridgeConfig | null
    if (c && typeof c.port === 'number') return c
  } catch {
    /* výchozí */
  }
  return { on: false, pin: '', port: 8787 }
}

export function saveBridgeConfig(c: BridgeConfig): void {
  localStorage.setItem(BRIDGE_KEY, JSON.stringify(c))
}

let bridgeUrl = ''
let bridgeError = ''
const bridgeListeners = new Set<() => void>()
const bridgeChanged = () => bridgeListeners.forEach((f) => f())
/** Adresa běžícího mostu, nebo prázdný řetězec. */
export const getBridgeUrl = () => bridgeUrl
/** Proč se most nespustil (např. obsazený port), nebo prázdný řetězec. */
export const getBridgeError = () => bridgeError
/** Upozorní na spuštění nebo zastavení mostu (i automatické při startu aplikace). */
export function onBridgeChange(f: () => void): () => void {
  bridgeListeners.add(f)
  return () => {
    bridgeListeners.delete(f)
  }
}

/** Spustí (nebo restartuje) most a vrátí adresu pro mobily. */
export async function startBridge(c: BridgeConfig, dataDir: string): Promise<string> {
  try {
    bridgeUrl = await invoke<string>('bridge_start', { port: c.port, pin: c.pin, base: dataDir })
    bridgeError = ''
  } catch (e) {
    bridgeError = String(e)
    throw e
  } finally {
    bridgeChanged()
  }
  return bridgeUrl
}

/** Kontrola adres, typu sítě a firewallu (Windows, bez oprávnění správce). */
export const diagnoseBridge = () => invoke<NetDiagnosis>('bridge_diagnose')
/** Povolí port mostu ve firewallu. Windows se zeptá na souhlas správce. */
export const allowBridgeFirewall = (port: number) => invoke<void>('bridge_allow_firewall', { port })

export async function stopBridge(): Promise<void> {
  await invoke('bridge_stop')
  bridgeUrl = ''
  bridgeChanged()
}

/** Otevře termín v Outlooku (desktop) nebo stáhne .ics (prohlížeč). */
export async function openCalendarItem(item: CalendarItem): Promise<void> {
  const content = buildIcs(item)
  const file = icsFileName(item.title)
  if (isDesktop) {
    await invoke('open_ics', { file, content })
    return
  }
  const url = URL.createObjectURL(new Blob([content], { type: 'text/calendar;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = file
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function openUrl(url: string): Promise<void> {
  if (isDesktop) await invoke('open_url', { url })
  else if (url.startsWith('mailto:')) window.location.href = url
  else window.open(url, '_blank', 'noopener')
}

/** HTTPS požadavek (ARES). Na desktopu přes Rust, v mobilu přes most, jinak přes fetch. */
export const http: HttpFn = async (req) => {
  if (isDesktop) return invoke<HttpResponse>('http_request', { method: req.method, url: req.url, headers: req.headers ?? [], body: req.body ?? null })
  if (mode === 'bridge') {
    const pin = loadSettings()?.pin ?? ''
    return (await (await bridgeFetch(pin, 'api/ares', { method: req.method, url: req.url, headers: req.headers ?? [], body: req.body ?? null })).json()) as HttpResponse
  }
  const res = await fetch(req.url, { method: req.method, headers: req.headers, body: req.body })
  return { status: res.status, body: await res.text() }
}

let lastBackup = ''
/** Datum poslední zálohy deníků (jen desktop), nebo prázdný řetězec. */
export const getLastBackup = () => lastBackup

/** Jednou denně zazálohuje deníky do O:\CRM\Zalohy. Na mobilu a v prohlížeči nic nedělá. */
export async function runBackup(dataDir: string, today: string): Promise<string> {
  if (!isDesktop) return ''
  lastBackup = await invoke<string>('backup_daily', { base: dataDir, today })
  return lastBackup
}

/** Otevře složku leadu v O:\CRM\Leady (založí ji, když chybí). */
export function openLeadFolder(dataDir: string, id: string, label: string): Promise<void> {
  return invoke('open_lead_folder', { base: dataDir, id, label })
}

// ---------- ranní upozornění emailem ----------

export interface SmtpConfig {
  host: string
  port: number
  security: 'starttls' | 'tls' | 'none'
  user: string
  pass: string
  from: string
}

/** Rozesílání na tomto PC (jen jeden počítač v kanceláři). Heslo zůstává jen na tomto PC. */
export interface NotifyConfig {
  on: boolean
  time: string
  smtp: SmtpConfig
  last?: { day: string; sent: number; errors: string[] }
}

export interface Profile {
  name: string
  email: string
  notify: boolean
}

const NOTIFY_KEY = 'ak-leady:notify'

export function loadNotifyConfig(): NotifyConfig {
  try {
    const c = JSON.parse(localStorage.getItem(NOTIFY_KEY) ?? 'null') as NotifyConfig | null
    if (c?.smtp) return c
  } catch {
    /* výchozí */
  }
  return { on: false, time: '07:30', smtp: { host: '', port: 587, security: 'starttls', user: '', pass: '', from: '' } }
}

export function saveNotifyConfig(c: NotifyConfig): void {
  localStorage.setItem(NOTIFY_KEY, JSON.stringify(c))
}

export const readProfiles = (dataDir: string) => invoke<Profile[]>('profiles_read', { base: dataDir })
export const writeProfile = (dataDir: string, user: string, profile: Profile) =>
  invoke<void>('profile_write', { base: dataDir, userDir: userDir(user), profile })
export const claimNotifyDay = (dataDir: string, today: string) => invoke<boolean>('notify_claim', { base: dataDir, today })
export const sendMail = (config: SmtpConfig, to: string, subject: string, body: string) => invoke<void>('smtp_send', { config, to, subject, body })
