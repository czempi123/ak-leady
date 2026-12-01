import { useState } from 'react'
import { todayLocal } from '../core/leads'
import { Icon, type IconName } from './Icon'
import { plural, useRepo, useToast } from './store'

const LINKS: [string, string, IconName][] = [
  ['', 'Přehled', 'home'],
  ['leady', 'Leady', 'users'],
  ['novy', 'Nový lead', 'plus'],
  ['sken', 'Sken vizitek', 'cam'],
]

function time(ts: number): string {
  return ts ? new Date(ts).toLocaleTimeString('cs-CZ', { hour: 'numeric', minute: '2-digit' }) : ''
}

export function Nav({ active }: { active: string }) {
  const repo = useRepo()
  const toast = useToast()
  const [menu, setMenu] = useState(false)
  const today = todayLocal()
  const late = repo.leads().filter((l) => l.stage < 4 && l.due && l.due <= today).length
  const syncing = repo.status === 'syncing'
  const pending = repo.pendingCount

  const sync = async () => {
    if (syncing) return
    const before = pending
    await repo.sync()
    if (repo.status === 'offline') toast(`O disk není dostupný. ${repo.lastError}`)
    else toast(before ? `Uloženo na O disk: ${plural(before, 'změna', 'změny', 'změn')}` : 'Vše je aktuální.')
  }

  const label = syncing
    ? 'Synchronizuji…'
    : repo.status === 'offline'
      ? 'Offline'
      : pending
        ? 'Synchronizovat'
        : repo.lastSync
          ? `Aktuální ${time(repo.lastSync)}`
          : 'Synchronizovat'

  return (
    <>
      <header className="bar">
        <nav className="nav glass" aria-label="Hlavní navigace">
          <a className="brand" href="#/">
            <span className="mark">AK</span>Leady
          </a>
          {LINKS.map(([k, l, ic]) => (
            <a key={k} className="l" href={`#/${k}`} aria-current={active === k ? 'page' : undefined}>
              <Icon name={ic} />
              {l}
              {k === '' && late > 0 && <span className="n">{late}</span>}
            </a>
          ))}
          <button
            className={`sync${syncing ? ' run' : ''}${repo.status === 'offline' ? ' offline' : ''}`}
            onClick={() => void sync()}
            title={repo.lastError || 'Uložit změny na O disk a načíst změny ostatních'}
          >
            <Icon name="sync" />
            <span className="st">{label}</span>
            {pending > 0 && !syncing && <span className="n">{pending}</span>}
          </button>
          <a className="l" href="#/nastaveni" aria-label="Nastavení" aria-current={active === 'nastaveni' ? 'page' : undefined}>
            <Icon name="gear" />
          </a>
          <button className="tog" aria-label="Menu" aria-expanded={menu} aria-controls="menu" onClick={() => setMenu(!menu)}>
            <span></span>
            <span></span>
          </button>
        </nav>
      </header>
      <div className="menu" id="menu" hidden={!menu} onClick={() => setMenu(false)}>
        {[...LINKS, ['nastaveni', 'Nastavení', 'gear'] as const].map(([k, l], i) => (
          <a key={k} href={`#/${k}`} style={{ ['--i' as string]: i }} aria-current={active === k ? 'page' : undefined}>
            {l}
          </a>
        ))}
      </div>
    </>
  )
}
