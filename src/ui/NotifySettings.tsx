import { useEffect, useState } from 'react'
import { buildTaskEmail } from '../core/notify'
import { todayLocal } from '../core/leads'
import { loadNotifyConfig, readProfiles, saveNotifyConfig, sendMail, writeProfile, type NotifyConfig, type Profile } from '../platform'
import { useRepo, useToast } from './store'

/** Upozornění emailem: vlastní adresa (každý) a rozesílání (jen jeden počítač v kanceláři). */
export function NotifySettings({ dataDir }: { dataDir: string }) {
  const repo = useRepo()
  const toast = useToast()
  const [me, setMe] = useState<Profile>({ name: repo.user, email: '', notify: true })
  const [c, setC] = useState<NotifyConfig>(loadNotifyConfig)
  const [sender, setSender] = useState(c.on)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    void readProfiles(dataDir)
      .then((list) => {
        const p = list.find((x) => x.name === repo.user)
        if (p) setMe(p)
      })
      .catch(() => undefined)
  }, [dataDir, repo.user])

  const saveMe = () =>
    void writeProfile(dataDir, repo.user, { ...me, name: repo.user, email: me.email.trim() }).then(
      () => toast(me.notify && me.email ? 'Ráno vám přijdou vaše úkoly.' : 'Uloženo.'),
      (e) => toast(String(e)),
    )

  const setSmtp = (k: keyof NotifyConfig['smtp'], v: string | number) => setC({ ...c, smtp: { ...c.smtp, [k]: v } })
  const saveSender = (on: boolean) => {
    const next = { ...c, on }
    saveNotifyConfig(next)
    setC(next)
    toast(on ? `Tento počítač bude rozesílat upozornění v ${c.time}.` : 'Rozesílání z tohoto počítače je vypnuté.')
  }
  const test = async () => {
    if (!me.email) return toast('Nejdřív vyplňte svůj email výše.')
    setBusy(true)
    const mail = buildTaskEmail(repo.user, repo.leads(), todayLocal()) ?? { subject: 'Zkušební email z AK Leady', body: 'Dobrý den,\n\nnastavení odesílání funguje. Na dnešek nemáte žádné úkoly.' }
    try {
      await sendMail(c.smtp, me.email, `[Test] ${mail.subject}`, mail.body)
      toast(`Odesláno na ${me.email}.`)
    } catch (e) {
      toast(String(e))
    }
    setBusy(false)
  }
  const smtpOk = c.smtp.host.trim() && c.smtp.from.includes('@') && c.smtp.port > 0

  return (
    <div>
      <label htmlFor="nt-email">Upozornění emailem</label>
      <div className="row-actions">
        <input className="f" id="nt-email" type="email" style={{ flex: '1 1 220px' }} value={me.email} placeholder="vas.email@aktrinec.cz" onChange={(e) => setMe({ ...me, email: e.target.value })} />
        <button type="button" className="btn g sm" onClick={saveMe}>
          Uložit
        </button>
      </div>
      <label className="check" style={{ marginTop: 8 }}>
        <input type="checkbox" checked={me.notify} onChange={(e) => setMe({ ...me, notify: e.target.checked })} />
        <span>Ráno mi poslat moje úkoly na dnešek a po termínu (jen když nějaké jsou)</span>
      </label>
      {!sender ? (
        <button type="button" className="linkbtn" onClick={() => setSender(true)}>
          Nastavit rozesílání z tohoto počítače
        </button>
      ) : (
        <div className="paste-mail">
          <p className="b6" style={{ margin: '0 0 12px' }}>
            Rozesílá jeden počítač za celou kancelář, nejlépe ten, který je ráno zapnutý (třeba ten s mostem pro mobily). Údaje schránky zůstávají jen na tomto počítači.
          </p>
          <div className="form">
            <div>
              <label htmlFor="nt-host">SMTP server</label>
              <input className="f" id="nt-host" value={c.smtp.host} placeholder="smtp.poskytovatel.cz" onChange={(e) => setSmtp('host', e.target.value)} />
            </div>
            <div>
              <label htmlFor="nt-port">Port a zabezpečení</label>
              <div className="row-actions" style={{ flexWrap: 'nowrap' }}>
                <input className="f mono" id="nt-port" style={{ width: 88 }} inputMode="numeric" value={c.smtp.port || ''} onChange={(e) => setSmtp('port', Number(e.target.value.replace(/\D/g, '')))} />
                <select className="f" aria-label="Zabezpečení" value={c.smtp.security} onChange={(e) => setSmtp('security', e.target.value)}>
                  <option value="starttls">STARTTLS (587)</option>
                  <option value="tls">SSL/TLS (465)</option>
                  <option value="none">Bez šifrování</option>
                </select>
              </div>
            </div>
            <div>
              <label htmlFor="nt-user">Uživatel</label>
              <input className="f" id="nt-user" value={c.smtp.user} autoComplete="off" onChange={(e) => setSmtp('user', e.target.value)} />
            </div>
            <div>
              <label htmlFor="nt-pass">Heslo</label>
              <input className="f" id="nt-pass" type="password" value={c.smtp.pass} autoComplete="new-password" onChange={(e) => setSmtp('pass', e.target.value)} />
            </div>
            <div>
              <label htmlFor="nt-from">Odesílatel</label>
              <input className="f" id="nt-from" value={c.smtp.from} placeholder="AK Leady <crm@aktrinec.cz>" onChange={(e) => setSmtp('from', e.target.value)} />
            </div>
            <div>
              <label htmlFor="nt-time">Kdy ráno</label>
              <input className="f" id="nt-time" type="time" value={c.time} onChange={(e) => setC({ ...c, time: e.target.value })} />
            </div>
          </div>
          {c.last && (
            <p className="c4" style={{ margin: '12px 0 0' }}>
              Naposledy {c.last.day}: odesláno {c.last.sent}
              {c.last.errors.length ? `. ${c.last.errors.join(' ')}` : ''}
            </p>
          )}
          <div className="row-actions" style={{ marginTop: 12 }}>
            <button type="button" className="btn g sm" disabled={!smtpOk || busy} onClick={() => void test()}>
              {busy ? 'Odesílám…' : 'Poslat zkušební email mně'}
            </button>
            {c.on ? (
              <>
                <button type="button" className="btn sm" disabled={!smtpOk} onClick={() => saveSender(true)}>
                  Uložit
                </button>
                <button type="button" className="btn g sm" onClick={() => saveSender(false)}>
                  Vypnout rozesílání
                </button>
              </>
            ) : (
              <button type="button" className="btn sm" disabled={!smtpOk} onClick={() => saveSender(true)}>
                Rozesílat z tohoto počítače
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
