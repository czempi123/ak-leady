import { invoke } from '@tauri-apps/api/core'
import type { HttpFn, HttpResponse } from './core/ares'
import { buildIcs, icsFileName, type CalendarItem } from './core/ics'
import { BrowserStorage, groupByFile, parseLines, toLines, userDir, type JournalStorage } from './core/storage'
import type { ChangeEvent } from './core/types'

/** Běží aplikace jako desktopová (Tauri), nebo v prohlížeči? */
export const isDesktop = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window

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
  return isDesktop ? new DesktopStorage(s.dataDir) : new BrowserStorage()
}

export function cacheKey(s: Settings): string {
  return `ak-leady:cache:${userDir(s.user)}:${s.dataDir}`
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
  else window.open(url, '_blank', 'noopener')
}

/** HTTPS požadavek (ARES). Na desktopu přes Rust, v prohlížeči přes fetch. */
export const http: HttpFn = async (req) => {
  if (isDesktop) return invoke<HttpResponse>('http_request', { method: req.method, url: req.url, headers: req.headers ?? [], body: req.body ?? null })
  const res = await fetch(req.url, { method: req.method, headers: req.headers, body: req.body })
  return { status: res.status, body: await res.text() }
}
