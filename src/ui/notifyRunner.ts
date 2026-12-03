import { reconnectList } from '../core/followup'
import { buildTaskEmail, isTimeToSend } from '../core/notify'
import { todayLocal } from '../core/leads'
import type { Repo } from '../core/repo'
import { claimNotifyDay, getBridgeUrl, loadNotifyConfig, readProfiles, saveNotifyConfig, sendMail } from '../platform'

/**
 * Ranní rozesílka: když je na tomto PC zapnutá a nastal čas, zabere si den pro celou kancelář
 * a každému, kdo si upozornění zapnul, pošle jeho úkoly. Vrací počet odeslaných emailů.
 */
export async function runNotify(repo: Repo, dataDir: string, now = new Date()): Promise<number> {
  const c = loadNotifyConfig()
  const today = todayLocal(now)
  if (!c.on || c.last?.day === today || !isTimeToSend(c.time, now)) return 0
  await repo.sync()
  if (repo.status === 'offline') return 0
  if (!(await claimNotifyDay(dataDir, today))) {
    saveNotifyConfig({ ...c, last: { day: today, sent: 0, errors: ['Dnes už rozeslal jiný počítač.'] } })
    return 0
  }
  let sent = 0
  const errors: string[] = []
  for (const p of await readProfiles(dataDir)) {
    if (!p.notify || !p.email) continue
    const mail = buildTaskEmail(p.name, repo.leads(), today, getBridgeUrl(), reconnectList(repo.leads(), repo.interactions(), p.name, today))
    if (!mail) continue
    try {
      await sendMail(c.smtp, p.email, mail.subject, mail.body)
      sent++
    } catch (e) {
      errors.push(`${p.name}: ${String(e)}`)
    }
  }
  saveNotifyConfig({ ...c, last: { day: today, sent, errors } })
  return sent
}
