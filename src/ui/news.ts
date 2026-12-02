import { AI_PROVIDERS, type AiProviderId } from '../core/ai'
import { buildNewsPrompt, newsFirms } from '../core/digest'
import { openUrl } from '../platform'
import { useRepo, useToast } from './store'

const AI_KEY = 'ak-leady:ai'

/** Otevře AI se zadáním na novinky u firem (jen názvy a IČO). */
export function useCompanyNews() {
  const repo = useRepo()
  const toast = useToast()
  const firms = newsFirms(repo.leads(), repo.user)
  const run = async () => {
    const prompt = buildNewsPrompt(firms)
    const id = (localStorage.getItem(AI_KEY) as AiProviderId) || 'chatgpt'
    const p = AI_PROVIDERS.find((x) => x.id === id) ?? AI_PROVIDERS[0]
    try {
      await navigator.clipboard.writeText(prompt)
    } catch {
      /* schránka nemusí být dostupná */
    }
    if (p.url) await openUrl(p.url(prompt))
    toast(p.url ? `Zadání odešlo do ${p.name}, je i ve schránce. Do AI jdou jen názvy firem a IČO.` : 'Zadání je ve schránce. Do AI jdou jen názvy firem a IČO.')
  }
  return { count: firms.length, run }
}

