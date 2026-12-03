import { useState } from 'react'
import { AI_PROVIDERS, type AiProviderId } from '../core/ai'
import { afterSend, buildEmailPrompt, historyText, isIncoming, MAILTO_LIMIT, mailtoUrl, parseEmailAnswer, parsePastedEmail, TEMPLATES } from '../core/emails'
import { addDays, formatDate, todayLocal } from '../core/leads'
import type { Lead } from '../core/types'
import { isDesktop, openUrl } from '../platform'
import { Icon } from './Icon'
import { useRepo, useToast } from './store'

const AI_KEY = 'ak-leady:ai'

const HINTS: Record<string, string> = {
  dekuji: 'Např. o čem jsme mluvili, co je zajímalo, co nabídnout',
  schuzka: 'Např. téma schůzky, návrh termínů, místo',
  nabidka: 'Např. rozsah služeb, cena, termín, co je v příloze',
  pripominka: 'Např. na co čekáme, do kdy',
  pozvanka: 'Např. název akce, datum, místo, téma',
  vlastni: 'Co má email říct',
}

/** Email přes vaši AI: zvolíte účel a body, AI napíše text, otevře se v Outlooku a zapíše do historie. */
export function EmailCard({ lead }: { lead: Lead }) {
  const repo = useRepo()
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [tid, setTid] = useState(TEMPLATES[0].id)
  const t = TEMPLATES.find((x) => x.id === tid) ?? TEMPLATES[0]
  const [points, setPoints] = useState('')
  const [reply, setReply] = useState<string | null>(null)
  const [answer, setAnswer] = useState('')
  const [draft, setDraft] = useState<{ subject: string; body: string } | null>(null)
  const [prov, setProv] = useState<AiProviderId>(() => (localStorage.getItem(AI_KEY) as AiProviderId) || 'chatgpt')
  const p = AI_PROVIDERS.find((x) => x.id === prov) ?? AI_PROVIDERS[0]
  const [log, setLog] = useState(true)
  const [picked, setPicked] = useState<Set<string>>(() => new Set())
  const today = todayLocal()
  const history = repo.interactions(lead.id)

  const askAi = async () => {
    const prompt = buildEmailPrompt({ lead, purpose: t.name, points, user: repo.user, reply: reply ?? '', history: history.filter((i) => picked.has(i.id)) })
    try {
      await navigator.clipboard.writeText(prompt)
    } catch {
      /* schránka nemusí být dostupná */
    }
    if (p.url) await openUrl(p.url(prompt))
    toast(p.url ? `Zadání je v ${p.name} i ve schránce. Odpověď zkopírujte zpět sem.` : 'Zadání je ve schránce. Vložte ho do své AI a odpověď zkopírujte zpět sem.')
  }

  const paste = (text: string) => {
    setAnswer(text)
    if (text.trim()) setDraft(parseEmailAnswer(text))
  }

  const send = async () => {
    if (!draft) return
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
    setDraft(null)
    setAnswer('')
    setPoints('')
    setReply(null)
    setPicked(new Set())
  }

  return (
    <section className="card glass r" style={{ ['--i' as string]: 2 }}>
      <div className="head" style={{ marginBottom: open ? 16 : 0 }}>
        <h2 className="h6">Email</h2>
        {!open && (
          <button className="btn g sm" onClick={() => setOpen(true)}>
            <Icon name="spark" />
            Napsat email
          </button>
        )}
      </div>
      {open && (
        <div className="form" style={{ gridTemplateColumns: 'minmax(0,1fr)' }}>
          <div className="chips" role="group" aria-label="Účel" style={{ margin: 0 }}>
            {TEMPLATES.map((x) => (
              <button type="button" key={x.id} className="chip sm" aria-pressed={x.id === tid} onClick={() => setTid(x.id)}>
                {x.name}
              </button>
            ))}
          </div>
          <div>
            <label htmlFor="em-p">Co v emailu musí být</label>
            <textarea className="f" id="em-p" style={{ minHeight: 88 }} value={points} onChange={(e) => setPoints(e.target.value)} placeholder={HINTS[tid] ?? ''} />
          </div>
          {history.length > 0 && (
            <div>
              <label>Z historie pro AI</label>
              <div className="pick-history">
                {history.slice(0, 8).map((i) => (
                  <label key={i.id} className="check">
                    <input
                      type="checkbox"
                      checked={picked.has(i.id)}
                      onChange={(e) => {
                        const next = new Set(picked)
                        if (e.target.checked) next.add(i.id)
                        else next.delete(i.id)
                        setPicked(next)
                      }}
                    />
                    <span>
                      <span className="c4">
                        {formatDate(i.date)} · {i.channel}
                      </span>{' '}
                      {i.text.length > 140 ? `${i.text.slice(0, 140)}…` : i.text}
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )}
          {reply === null ? (
            <button type="button" className="linkbtn" style={{ justifySelf: 'start', marginTop: -8 }} onClick={() => setReply('')}>
              Odpovídám na email
            </button>
          ) : (
            <div>
              <label htmlFor="em-r">Email, na který odpovídáte</label>
              <textarea className="f" id="em-r" style={{ minHeight: 88 }} value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Vložte text jejich emailu" />
            </div>
          )}
          <div className="row-actions">
            <select className="f fit" value={prov} aria-label="AI" onChange={(e) => {
              setProv(e.target.value as AiProviderId)
              localStorage.setItem(AI_KEY, e.target.value)
            }}>
              {AI_PROVIDERS.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
            <button type="button" className="btn" onClick={() => void askAi()}>
              <Icon name="spark" />
              {p.url ? `Napsat v ${p.name}` : 'Zkopírovat zadání'}
            </button>
          </div>
          <p className="c4" style={{ margin: '-8px 0 0' }}>
            <Icon name="lock" size={12} /> Do AI jde účel, vaše body, firma, obor, osoba, štítky a jen zaškrtnutá historie. Kontakty ani protistrany ne.
          </p>
          <div>
            <label htmlFor="em-a">Odpověď AI</label>
            <textarea className="f" id="em-a" style={{ minHeight: 72 }} value={answer} onChange={(e) => paste(e.target.value)} placeholder="Zkopírujte sem celou odpověď (Předmět: … a text)" />
            {!draft && (
              <button type="button" className="linkbtn" onClick={() => setDraft(t.build({ lead, user: repo.user }))}>
                Bez AI: začít ze vzoru
              </button>
            )}
          </div>
          {draft && (
            <>
              <div>
                <label htmlFor="em-s">Předmět</label>
                <input className="f" id="em-s" value={draft.subject} onChange={(e) => setDraft({ ...draft, subject: e.target.value })} />
              </div>
              <div>
                <label htmlFor="em-b">Text</label>
                <textarea className="f" id="em-b" style={{ minHeight: 220 }} value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} />
                {/\[[^\]]+\]/.test(draft.subject + draft.body) && <p className="b6" style={{ margin: '6px 0 0', color: 'var(--warn)' }}>Doplňte místa v hranatých závorkách.</p>}
              </div>
              {!lead.email && <p className="b6" style={{ margin: 0, color: 'var(--warn)' }}>Lead nemá email, adresu doplníte v poště.</p>}
              <label className="check">
                <input type="checkbox" checked={log} onChange={(e) => setLog(e.target.checked)} />
                <span>
                  Zapsat do historie
                  {t.next && `, další krok: ${t.next.text} (${formatDate(addDays(today, t.next.days))})`}
                </span>
              </label>
            </>
          )}
          <div className="row-actions">
            {draft && (
              <button className="btn" onClick={() => void send()}>
                {isDesktop ? 'Otevřít v Outlooku' : 'Otevřít v poště'}
              </button>
            )}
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
