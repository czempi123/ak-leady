import { useEffect, useMemo, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { localStorageKV, Repo } from './core/repo'
import { todayLocal } from './core/leads'
import { deleteLeads, insertSamples, SAMPLE_TAG } from './core/sample'
import { cacheKey, createStorage, defaultSettings, isDesktop, loadSettings, saveSettings, type Settings } from './platform'
import { LeadDetail } from './ui/LeadDetail'
import { LeadForm } from './ui/LeadForm'
import { LeadList } from './ui/LeadList'
import { Nav } from './ui/Nav'
import { Overview } from './ui/Overview'
import { ScanPage } from './ui/ScanPage'
import { RepoProvider, ToastProvider } from './ui/Providers'
import { plural, useRepo, useRoute, useToast } from './ui/store'

const AUTO_SYNC_MS = 60_000

export default function App() {
  const [settings, setSettings] = useState<Settings | null>(loadSettings)
  const save = (s: Settings) => {
    saveSettings(s)
    setSettings(s)
    window.location.hash = '#/'
  }
  if (!settings) return <SettingsForm onSave={save} />
  return <Main key={cacheKey(settings)} settings={settings} onSettings={save} />
}

function Main({ settings, onSettings }: { settings: Settings; onSettings: (s: Settings) => void }) {
  const repo = useMemo(
    () => new Repo(createStorage(settings), settings.user, localStorageKV, { cacheKey: cacheKey(settings) }),
    [settings],
  )

  useEffect(() => {
    void repo.sync()
    const timer = setInterval(() => void repo.sync(), AUTO_SYNC_MS)
    const onFocus = () => void repo.sync()
    window.addEventListener('focus', onFocus)
    window.addEventListener('online', onFocus)
    // Lokální změnu odešleme chvíli po uložení, ať se drobné úpravy spojí do jednoho zápisu.
    let debounce: ReturnType<typeof setTimeout> | undefined
    let lastPending = repo.pendingCount
    const unsub = repo.subscribe(() => {
      if (repo.pendingCount > lastPending) {
        clearTimeout(debounce)
        debounce = setTimeout(() => void repo.sync(), 1500)
      }
      lastPending = repo.pendingCount
    })
    return () => {
      clearInterval(timer)
      clearTimeout(debounce)
      window.removeEventListener('focus', onFocus)
      window.removeEventListener('online', onFocus)
      unsub()
    }
  }, [repo])

  return (
    <RepoProvider repo={repo}>
      <ToastProvider>
        <Routes settings={settings} onSettings={onSettings} />
      </ToastProvider>
    </RepoProvider>
  )
}

function Routes({ settings, onSettings }: { settings: Settings; onSettings: (s: Settings) => void }) {
  const [page, id] = useRoute()
  const repo = useRepo()
  let body
  if (page === 'leady') body = <LeadList />
  else if (page === 'lead' && id) body = <LeadDetail id={id} />
  else if (page === 'novy') body = <LeadForm key="new" />
  else if (page === 'sken') body = <ScanPage />
  else if (page === 'upravit' && id) body = <LeadForm key={id} id={id} />
  else if (page === 'nastaveni') body = <SettingsForm initial={settings} onSave={onSettings} embedded />
  else body = <Overview />
  const active = page === 'lead' || page === 'upravit' ? 'leady' : (page ?? '')
  return (
    <>
      <Nav active={active} />
      <main className="wrap" id="main" tabIndex={-1}>
        {repo.status === 'offline' && (
          <p className="pill offline" style={{ display: 'inline-block', marginTop: 24 }}>
            Bez připojení k O disku. Změny se uloží, až bude dostupný.
          </p>
        )}
        {body}
      </main>
    </>
  )
}

function SettingsForm({
  initial,
  onSave,
  embedded,
}: {
  initial?: Settings
  onSave: (s: Settings) => void
  embedded?: boolean
}) {
  const [s, setS] = useState<Settings>(initial ?? { user: '', dataDir: '' })
  useEffect(() => {
    if (!initial) void defaultSettings().then((d) => setS((cur) => ({ user: cur.user || d.user, dataDir: cur.dataDir || d.dataDir })))
  }, [initial])
  const ok = s.user.trim().length > 1 && (!isDesktop || s.dataDir.trim())
  return (
    <form
      className={`card glass setup${embedded ? '' : ' r'}`}
      onSubmit={(e) => {
        e.preventDefault()
        if (ok) onSave({ user: s.user.trim(), dataDir: s.dataDir.trim() })
      }}
    >
      <h1 className="h4">{embedded ? 'Nastavení' : 'Leady AK Třinec'}</h1>
      <div className="form" style={{ gridTemplateColumns: 'minmax(0,1fr)', marginTop: 24 }}>
        <div>
          <label htmlFor="su">Vaše jméno</label>
          <input className="f" id="su" value={s.user} onChange={(e) => setS({ ...s, user: e.target.value })} placeholder="Jan Novák" autoFocus />
        </div>
        {isDesktop && (
          <div>
            <label htmlFor="sd">Složka dat na O disku</label>
            <input className="f mono" id="sd" value={s.dataDir} onChange={(e) => setS({ ...s, dataDir: e.target.value })} />
          </div>
        )}
        {!isDesktop && <p className="c4" style={{ margin: 0 }}>Zkušební režim v prohlížeči: data zůstávají jen v tomto prohlížeči.</p>}
        {embedded && <ClaudeConnector user={s.user} dataDir={s.dataDir} />}
        {embedded && <DataTools />}
        <div className="row-actions">
          <button className="btn" disabled={!ok}>
            {embedded ? 'Uložit' : 'Začít'}
          </button>
          {embedded && (
            <a className="btn g" href="#/">
              Zpět
            </a>
          )}
        </div>
      </div>
    </form>
  )
}

/** Návod na připojení Claude Desktop přes lokální konektor (stejná aplikace s parametrem --mcp). */
function ClaudeConnector({ user, dataDir }: { user: string; dataDir: string }) {
  const [exe, setExe] = useState('O:\\CRM\\App\\AK Leady.exe')
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (isDesktop) void invoke<string>('exe_path').then(setExe)
  }, [])
  const config = JSON.stringify(
    { mcpServers: { 'ak-leady': { command: exe, args: ['--mcp', '--user', user.trim(), ...(dataDir ? ['--data', dataDir] : [])] } } },
    null,
    2,
  )
  return (
    <div>
      <label>Konektor pro Claude Desktop</label>
      <p className="b6" style={{ margin: '0 0 8px' }}>
        V Claude Desktop otevřete Nastavení → Vývojář → Upravit konfiguraci a vložte text níže (jiné servery v souboru ponechte). Po restartu Claude umí hledat leady, založit lead z fotky vizitky a uložit rešerši.
      </p>
      <textarea className="f mono" readOnly value={config} style={{ minHeight: 160, fontSize: 12 }} />
      <button
        type="button"
        className="btn g sm"
        style={{ marginTop: 8 }}
        onClick={() =>
          void navigator.clipboard.writeText(config).then(
            () => setCopied(true),
            () => setCopied(false),
          )
        }
      >
        {copied ? 'Zkopírováno' : 'Zkopírovat'}
      </button>
    </div>
  )
}

/** Testovací nástroje: ukázková data a vyčištění kontaktů. */
function DataTools() {
  const repo = useRepo()
  const toast = useToast()
  const [confirm, setConfirm] = useState(false)
  const samples = repo.leads().filter((l) => l.tags.includes(SAMPLE_TAG)).length
  const total = repo.leads().length
  return (
    <div>
      <label>Data pro testování</label>
      <p className="b6" style={{ margin: '0 0 8px' }}>
        Ukázkové leady jsou smyšlené a mají štítek „{SAMPLE_TAG}“, takže je jde kdykoliv odstranit bez zásahu do skutečných kontaktů.
      </p>
      <div className="row-actions">
        <button type="button" className="btn g sm" onClick={() => toast(`Vloženo: ${plural(insertSamples(repo, todayLocal()), 'ukázkový lead', 'ukázkové leady', 'ukázkových leadů')}.`)}>
          Vložit ukázková data
        </button>
        {samples > 0 && (
          <button type="button" className="btn g sm" onClick={() => toast(`Odstraněno: ${plural(deleteLeads(repo, true), 'lead', 'leady', 'leadů')}.`)}>
            Odstranit ukázková data ({samples})
          </button>
        )}
      </div>
      {total > 0 && (
        <div className="row-actions" style={{ marginTop: 8 }}>
          {confirm ? (
            <>
              <span className="b6" style={{ color: 'var(--warn)' }}>
                {isDesktop
                  ? `Smaže všech ${total} kontaktů pro celou kancelář, nejen pro vás.`
                  : `Smaže všech ${total} kontaktů v tomto prohlížeči.`}
              </span>
              <button
                type="button"
                className="btn danger sm"
                onClick={() => {
                  toast(`Smazáno: ${plural(deleteLeads(repo, false), 'lead', 'leady', 'leadů')}.`)
                  setConfirm(false)
                }}
              >
                Opravdu smazat vše
              </button>
              <button type="button" className="btn g sm" onClick={() => setConfirm(false)}>
                Ne
              </button>
            </>
          ) : (
            <button type="button" className="btn g sm" onClick={() => setConfirm(true)}>
              Smazat všechny kontakty
            </button>
          )}
        </div>
      )}
    </div>
  )
}
