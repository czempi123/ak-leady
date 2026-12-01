import { useEffect, useState, type ReactNode } from 'react'
import type { Repo } from '../core/repo'
import { RepoContext, ToastContext } from './store'

export function RepoProvider({ repo, children }: { repo: Repo; children: ReactNode }) {
  return <RepoContext.Provider value={repo}>{children}</RepoContext.Provider>
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState('')
  useEffect(() => {
    if (!msg) return
    const t = setTimeout(() => setMsg(''), 3200)
    return () => clearTimeout(t)
  }, [msg])
  return (
    <ToastContext.Provider value={setMsg}>
      {children}
      <div className="toast glass" role="status" hidden={!msg}>
        {msg}
      </div>
    </ToastContext.Provider>
  )
}
