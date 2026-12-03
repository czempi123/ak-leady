import { useEffect, useMemo, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { localStorageKV, Repo } from './core/repo'
import { formatDate, todayLocal } from './core/leads'
import { deleteLeads, insertSamples, SAMPLE_TAG } from './core/sample'
import {
  cacheKey,
  checkBridgePin,
  createStorage,
  defaultSettings,
  getBridgeError,
  getBridgeUrl,
  onBridgeChange,
  getMode,
  getLastBackup,
  isDesktop,
  loadBridgeConfig,
  loadSettings,
  runBackup,
  saveBridgeConfig,
  saveSettings,
  startBridge,
  stopBridge,
  type BridgeConfig,
  type Settings,
} from './platform'
import { ConflictPage } from './ui/ConflictPage'
import { NotifySettings } from './ui/NotifySettings'
import { QrCode } from './ui/QrCode'
import { runNotify } from './ui/notifyRunner'
import { LeadDetail } from './ui/LeadDetail'
import { LeadForm } from './ui/LeadForm'
import { LeadList } from './ui/LeadList'
import { Nav } from './ui/Nav'
import { Overview } from './ui/Overview'
import { ScanPage } from './ui/ScanPage'
import { BridgeHelp } from './ui/BridgeHelp'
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

  // Denní záloha deníků: udělá ji první PC, které aplikaci ten den spustí.
  useEffect(() => {
    if (isDesktop) void runBackup(settings.dataDir, todayLocal()).catch(() => undefined)
  }, [settings.dataDir])

  // Ranní upozornění emailem (jen na počítači, který má rozesílání zapnuté).
  useEffect(() => {
    if (!isDesktop) return
    const tick = () => void runNotify(repo, settings.dataDir).catch(() => undefined)
    const first = setTimeout(tick, 15_000)
    const timer = setInterval(tick, 5 * 60_000)
    return () => {
      clearTimeout(first)
      clearInterval(timer)
    }
  }, [repo, settings.dataDir])

  // Most pro mobily se na tomto PC spouští sám, pokud je zapnutý.
  useEffect(() => {
    const c = loadBridgeConfig()
    if (isDesktop && c.on && !getBridgeUrl()) void startBridge(c, settings.dataDir).catch(() => undefined)
  }, [settings.dataDir])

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
  else if (page === 'stret') body = <ConflictPage />
  else if (page === 'upravit' && id) body = <LeadForm key={id} id={id} />
  else if (page === 'nastaveni') body = <SettingsForm initial={settings} onSave={onSettings} embedded />
  else body = <Overview />
  const active = page === 'lead' || page === 'upravit' || page === 'stret' ? 'leady' : (page ?? '')
  return (
    <>
      <Nav active={active} />
      <main className="wrap" id="main" tabIndex={-1}>
        {repo.status === 'offline' && (
          <p className="pill offline" style={{ display: 'inline-block', marginTop: 24 }}>
            {getMode() === 'bridge'
              ? 'Bez spojení s kanceláří. Jste na Wi-Fi kanceláře? Změny se uloží, až bude spojení zpět.'
              : 'Bez připojení k O disku. Změny se uloží, až bude dostupný.'}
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
  const mode = getMode()
  const [s, setS] = useState<Settings>(initial ?? { user: '', dataDir: '' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!initial) void defaultSettings().then((d) => setS((cur) => ({ ...cur, user: cur.user || d.user, dataDir: cur.dataDir || d.dataDir })))
  }, [initial])
  const ok = s.user.trim().length > 1 && (mode !== 'desktop' || s.dataDir.trim()) && (mode !== 'bridge' || (s.pin ?? '').trim())
  return (
    <form
      className={`card glass setup${embedded ? '' : ' r'}`}
      onSubmit={(e) => {
        e.preventDefault()
        if (!ok || busy) return
        const next: Settings = { user: s.user.trim(), dataDir: s.dataDir.trim(), ...(mode === 'bridge' ? { pin: (s.pin ?? '').trim() } : {}) }
        if (mode !== 'bridge') return onSave(next)
        setBusy(true)
        setError('')
        void checkBridgePin(next.pin ?? '').then((msg) => {
          setBusy(false)
          if (msg) setError(msg)
          else onSave(next)
        })
      }}
    >
      <h1 className="h4">{embedded ? 'Nastavení' : 'Leady AK Třinec'}</h1>
      <div className="form" style={{ gridTemplateColumns: 'minmax(0,1fr)', marginTop: 24 }}>
        <div>
          <label htmlFor="su">Vaše jméno</label>
          <input className="f" id="su" value={s.user} onChange={(e) => setS({ ...s, user: e.target.value })} placeholder="Jan Novák" autoFocus />
        </div>
        {mode === 'desktop' && (
          <div>
            <label htmlFor="sd">Složka dat na O disku</label>
            <input className="f mono" id="sd" value={s.dataDir} onChange={(e) => setS({ ...s, dataDir: e.target.value })} />
          </div>
        )}
        {mode === 'bridge' && (
          <div>
            <label htmlFor="sp">PIN kanceláře</label>
            <input
              className="f mono"
              id="sp"
              type="password"
              inputMode="numeric"
              autoComplete="current-password"
              value={s.pin ?? ''}
              onChange={(e) => setS({ ...s, pin: e.target.value })}
            />
            <p className="b6" style={{ margin: '8px 0 0' }}>PIN najdete v aplikaci na počítači v Nastavení, část Mobily.</p>
          </div>
        )}
        {mode === 'browser' && <p className="c4" style={{ margin: 0 }}>Zkušební režim v prohlížeči: data zůstávají jen v tomto prohlížeči.</p>}
        {error && <div className="err">{error}</div>}
        {embedded && mode === 'desktop' && <NotifySettings dataDir={s.dataDir} />}
        {embedded && mode === 'desktop' && <BridgeSettings dataDir={s.dataDir} />}
        {embedded && mode === 'desktop' && <ClaudeConnector user={s.user} dataDir={s.dataDir} />}
        {embedded && mode === 'desktop' && (
          <div>
            <label>Zálohy</label>
            <p className="b6" style={{ margin: 0 }}>
              {getLastBackup() ? `Poslední záloha ${formatDate(getLastBackup())}` : 'Záloha zatím neproběhla'}, složka Zalohy vedle složky dat. Každý den jedna, drží se 60 dní.
            </p>
          </div>
        )}
        {embedded && <DataTools />}
        <div className="row-actions">
          <button className="btn" disabled={!ok || busy}>
            {busy ? 'Ověřuji PIN…' : embedded ? 'Uložit' : 'Začít'}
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

function randomPin(): string {
  const a = new Uint32Array(1)
  crypto.getRandomValues(a)
  return String(a[0] % 1_000_000).padStart(6, '0')
}

/** Most pro mobily: tento počítač zpřístupní aplikaci telefonům na Wi-Fi kanceláře. */
function BridgeSettings({ dataDir }: { dataDir: string }) {
  const [c, setC] = useState<BridgeConfig>(loadBridgeConfig)
  const [url, setUrl] = useState(getBridgeUrl)
  const [shown, setShown] = useState('')
  const [error, setError] = useState(getBridgeError)
  // Most se spouští i sám při startu aplikace: adresu (nebo chybu) převezmeme, až bude.
  useEffect(
    () =>
      onBridgeChange(() => {
        setUrl(getBridgeUrl())
        setError(getBridgeError())
      }),
    [],
  )
  const apply = async (next: BridgeConfig) => {
    setError('')
    setShown('')
    try {
      if (next.on) setUrl(await startBridge(next, dataDir))
      else {
        await stopBridge()
        setUrl('')
      }
      saveBridgeConfig(next)
      setC(next)
    } catch (e) {
      setError(String(e))
    }
  }
  return (
    <div>
      <label>Mobily</label>
      <p className="b6" style={{ margin: '0 0 8px' }}>
        Tento počítač může zpřístupnit leady telefonům na Wi-Fi kanceláře. Funguje jen v kanceláři a jen dokud je tento počítač zapnutý s otevřenou aplikací.
      </p>
      {c.on ? (
        <>
          <div className="bridge">
            <div>
              <span className="c4">Adresa pro telefon</span>
              <strong className="mono">{shown || url || 'spouštím…'}</strong>
            </div>
            <div>
              <span className="c4">PIN</span>
              <strong className="mono">{c.pin}</strong>
            </div>
          </div>
          {url && (
            <div className="qr-wrap">
              <QrCode text={shown || url} />
              <span className="b6">Namiřte fotoaparát telefonu na kód, otevře se adresa.</span>
            </div>
          )}
          <p className="b6" style={{ margin: '8px 0' }}>
            Adresu otevřete v telefonu, zadejte jméno a PIN a přidejte si stránku na plochu.
          </p>
          {url && isDesktop && <BridgeHelp url={shown || url} port={c.port} onPick={setShown} />}
          <div className="row-actions">
            <button type="button" className="btn g sm" onClick={() => void apply({ ...c, pin: randomPin() })}>
              Nový PIN
            </button>
            <button type="button" className="btn g sm" onClick={() => void apply({ ...c, on: false })}>
              Vypnout
            </button>
          </div>
        </>
      ) : (
        <div className="row-actions">
          <button type="button" className="btn g sm" onClick={() => void apply({ ...c, on: true, pin: c.pin || randomPin() })}>
            Zapnout pro mobily
          </button>
        </div>
      )}
      {error && <div className="err">{error}</div>}
    </div>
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
                {getMode() !== 'browser'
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
