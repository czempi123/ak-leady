import { createContext, useContext, useEffect, useState, useSyncExternalStore } from 'react'
import type { Repo } from '../core/repo'

export const RepoContext = createContext<Repo | null>(null)
export const ToastContext = createContext<(msg: string) => void>(() => {})

const versions = new WeakMap<Repo, number>()

/** Vrátí úložiště a překreslí komponentu při každé změně dat nebo stavu synchronizace. */
export function useRepo(): Repo {
  const repo = useContext(RepoContext)
  if (!repo) throw new Error('RepoProvider chybí')
  useSyncExternalStore(
    (cb) =>
      repo.subscribe(() => {
        versions.set(repo, (versions.get(repo) ?? 0) + 1)
        cb()
      }),
    () => versions.get(repo) ?? 0,
  )
  return repo
}

/** Hash routa: #/, #/leady, #/lead/<id>, #/novy, #/upravit/<id>, #/nastaveni */
export function useRoute(): string[] {
  const read = () => window.location.hash.replace(/^#\/?/, '').split('/').filter(Boolean)
  const [route, setRoute] = useState(read)
  useEffect(() => {
    const on = () => {
      setRoute(read())
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return route
}

export function go(path: string): void {
  window.location.hash = `#/${path}`
}

export const useToast = () => useContext(ToastContext)

export function plural(n: number, one: string, few: string, many: string): string {
  return `${n} ${n === 1 ? one : n >= 2 && n <= 4 ? few : many}`
}
