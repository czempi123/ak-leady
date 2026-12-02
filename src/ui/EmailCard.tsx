import { useState } from 'react'
import { afterSend, historyText, isIncoming, MAILTO_LIMIT, mailtoUrl, parsePastedEmail, TEMPLATES } from '../core/emails'
import { addDays, formatDate, todayLocal } from '../core/leads'
import type { Lead } from '../core/types'
import { isDesktop, openUrl } from '../platform'
import { useRepo, useToast } from './store'

/** Email ze šablony: doplní údaje leadu, otevře ho v Outlooku a zapíše do historie. */
export function EmailCard({ lead }: { lead: Lead }) {
  const repo = useRepo()
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [tid, setTid] = useState(TEMPLATES[0].id)
  const t = TEMPLATES.find((x) => x.id === tid) ?? TEMPLATES[0]
  const [draft, setDraft] = useState(() => t.build({ lead, user: repo.user }))
  const [log, setLog] = useState(true)
  const today = todayLocal()

  const pick = (id: string) => {
    const next = TEMPLATES.find((x) => x.id === id) ?? TEMPLATES[0]
    setTid(id)
    setDraft(next.build({ lead, user: repo.user }))
  }

  const send = async () => {
    let url = mailtoUrl(lead.email, draft.subject, draft.body)
    let copied = false
    // Dlouhý text by Outlook oříznul: tělo dáme do schránky a otevřeme jen adresu s předmětem.
    if (url.length > MAILTO_LIMIT) {
      try {
        await navigator.clipboard.writeText(draft.body)
        copied = true
      } catch {
        /* schránka nemusí být dostupná */
      }
      url = mailtoUrl(lead.email, draft.subject, copied ? '' : draft.body)
    }
    try {
      await openUrl(url)
    } catch (e) {
      toast(`Poštu se nepodařilo otevřít: ${String(e)}`)
      return
    }
    if (log) {
      const r = afterSend(t, lead, draft.subject, today)
      repo.addInteraction(r.interaction)
      if (Object.keys(r.update).length) repo.updateLead(lead.id, r.update)
    }
    toast(copied ? 'Text emailu je ve schránce, vložte ho do zprávy (Ctrl+V).' : log ? 'Email je připravený v poště a zapsaný do historie.' : 'Email je připravený v poště.')
    setOpen(false)
  }

  const copy = () =>
    void navigator.clipboard.writeText(`${draft.subject}\n\n${draft.body}`).then(
      () => toast('Zkopírováno.'),
      () => toast('Schránka není dostupná.'),
    )

  return (
    <section className="card glass r" style={{ ['--i' as string]: 2 }}>
      <div className="head" style={{ marginBottom: open ? 16 : 0 }}>
        <h2 className="h6">Email</h2>
        {!open && (
          <button className="btn g sm" onClick={() => setOpen(true)}>
            Napsat ze šablony
          </button>
        )}
      </div>
      {open && (
        <div className="form" style={{ gridTemplateColumns: 'minmax(0,1fr)' }}>
          <div className="chips" role="group" aria-label="Šablona" style={{ margin: 0 }}>
            {TEMPLATES.map((x) => (
              <button type="button" key={x.id} className="chip sm" aria-pressed={x.id === tid} onClick={() => pick(x.id)}>
                {x.name}
              </button>
            ))}
          </div>
          {!lead.email && <p className="b6" style={{ margin: 0, color: 'var(--warn)' }}>Lead nemá email, adresu doplníte v poště.</p>}
          <div>
            <label htmlFor="em-s">Předmět</label>
            <input className="f" id="em-s" value={draft.subject} onChange={(e) => setDraft({ ...draft, subject: e.target.value })} />
          </div>
          <div>
            <label htmlFor="em-b">Text</label>
            <textarea className="f" id="em-b" style={{ minHeight: 220 }} value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} />
            {/\[[^\]]+\]/.test(draft.subject + draft.body) && <p className="b6" style={{ margin: '6px 0 0', color: 'var(--warn)' }}>Doplňte místa v hranatých závorkách.</p>}
          </div>
          <label className="check">
            <input type="checkbox" checked={log} onChange={(e) => setLog(e.target.checked)} />
            <span>
              Zapsat do historie
              {t.next && `, další krok: ${t.next.text} (${formatDate(addDays(today, t.next.days))})`}
            </span>
          </label>
          <div className="row-actions">
            <button className="btn" onClick={() => void send()}>
              {isDesktop ? 'Otevřít v Outlooku' : 'Otevřít v poště'}
            </button>
            <button className="btn g sm" onClick={copy}>
              Zkopírovat
            </button>
            <button className="btn g sm" onClick={() => setOpen(false)}>
              Zavřít
            </button>
          </div>
        </div>
      )}
    </section>
  )
}

/** Zápis emailu do historie: text zkopírovaný z Outlooku (nejlépe s hlavičkou Od, Odesláno, Předmět). */
export function PasteEmail({ lead, onDone }: { lead: Lead; onDone: () => void }) {
  const repo = useRepo()
  const toast = useToast()
  const [text, setText] = useState('')
  const mail = parsePastedEmail(text)
  const [dir, setDir] = useState<'auto' | 'in' | 'out'>('auto')
  const incoming = dir === 'auto' ? isIncoming(mail, lead) : dir === 'in'
  const date = mail.date || todayLocal()
  const save = () => {
    repo.addInteraction({ leadId: lead.id, channel: 'Email', date, text: historyText(mail, incoming) })
    if (lead.stage === 0) repo.updateLead(lead.id, { stage: 1 })
    toast('Email zapsán do historie.')
    onDone()
  }
  return (
    <div className="paste-mail">
      <p className="b6" style={{ margin: '0 0 8px' }}>
        V Outlooku otevřete email, zvolte Přeposlat, označte text od řádku Od: dolů a zkopírujte ho sem. Stačí i samotný text.
      </p>
      <textarea className="f" style={{ minHeight: 140 }} value={text} onChange={(e) => setText(e.target.value)} placeholder={'Od: …\nOdesláno: …\nPředmět: …\n\nText emailu'} aria-label="Text emailu" autoFocus />
      {text.trim() && (
        <div className="row-actions" style={{ marginTop: 8 }}>
          <div className="chips" role="group" aria-label="Směr" style={{ margin: 0 }}>
            <button type="button" className="chip sm" aria-pressed={incoming} onClick={() => setDir('in')}>
              Přijatý
            </button>
            <button type="button" className="chip sm" aria-pressed={!incoming} onClick={() => setDir('out')}>
              Odeslaný
            </button>
          </div>
          <span className="c4">
            {formatDate(date)}
            {mail.subject && ` · ${mail.subject}`}
          </span>
        </div>
      )}
      <div className="row-actions" style={{ marginTop: 8 }}>
        <button type="button" className="btn sm" disabled={!text.trim()} onClick={save}>
          Zapsat email
        </button>
        <button type="button" className="btn g sm" onClick={onDone}>
          Zrušit
        </button>
      </div>
    </div>
  )
}
