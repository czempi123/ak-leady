import { useState } from 'react'
import { searchParty } from '../core/conflict'
import { initials } from '../core/leads'
import { Icon } from './Icon'
import { go, useRepo } from './store'

/** Rychlá kontrola střetu zájmů: kde se subjekt vyskytuje (náš klient, lead, protistrana). */
export function ConflictPage() {
  const repo = useRepo()
  const [name, setName] = useState('')
  const [ico, setIco] = useState('')
  const q = { name: name.trim(), ico: ico.replace(/\D/g, '') }
  const ready = q.name.length >= 3 || q.ico.length === 8
  const hits = ready ? searchParty(q, repo.leads()) : []
  return (
    <>
      <div className="tools r">
        <a className="btn g sm" href="#/leady">
          <Icon name="back" />
          Leady
        </a>
        <h1 className="h4 grow">Kontrola střetu zájmů</h1>
      </div>
      <section className="card glass r" style={{ ['--i' as string]: 1 }}>
        <div className="form">
          <div>
            <label htmlFor="cf-n">Firma nebo osoba</label>
            <input className="f" id="cf-n" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ocel Třinec a.s." autoFocus />
          </div>
          <div>
            <label htmlFor="cf-i">IČO</label>
            <input className="f mono" id="cf-i" value={ico} onChange={(e) => setIco(e.target.value)} inputMode="numeric" placeholder="12345678" />
          </div>
        </div>
        <div style={{ marginTop: 16 }}>
          {!ready && <p className="b6">Zadejte aspoň 3 znaky názvu nebo celé IČO.</p>}
          {ready && !hits.length && (
            <p className="b6">
              <Icon name="check" size={14} /> V evidenci leadů a klientů žádná shoda.
            </p>
          )}
          {hits.map((h, i) => (
            <div key={`${h.lead.id}-${i}`} className="row" role="link" tabIndex={0} onClick={() => go(`lead/${h.lead.id}`)} onKeyDown={(e) => e.key === 'Enter' && go(`lead/${h.lead.id}`)}>
              <div className="av">{initials(h.lead.name || h.lead.firm)}</div>
              <div className="who">
                <b>{[h.lead.firm, h.lead.name].filter(Boolean).join(' – ')}</b>
                <span className="b6">{h.where}</span>
              </div>
              {h.lead.stage === 4 && <span className="pill late">klient</span>}
            </div>
          ))}
          <p className="c4" style={{ margin: '16px 0 0' }}>
            Prohledá jen tuto evidenci (leady, klienty a jejich protistrany). Spisovou evidenci kanceláře nenahrazuje.
          </p>
        </div>
      </section>
    </>
  )
}
