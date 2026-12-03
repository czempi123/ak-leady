import { addDays } from './leads'
import type { Repo } from './repo'
import type { Stage } from './types'

/** Štítek, podle kterého se ukázková data poznají a dají se zase odstranit. */
export const SAMPLE_TAG = 'ukázka'

type Sample = {
  name: string; role: string; firm: string; obor: string; email: string; tel: string; web: string
  met: string; metAgo: number; stage: Stage; next: string; dueIn: number; tags: string[]
  history: [number, string, string][]
  counterparties?: string[]
}

// Smyšlené osoby a firmy, jakákoliv shoda se skutečností je náhodná.
const SAMPLES: Sample[] = [
  { name: 'Ing. Petra Nováková', role: 'Finanční ředitelka', firm: 'Beskyd Steel s.r.o.', obor: 'Strojírenství', email: 'p.novakova@beskydsteel.example', tel: '+420 555 123 456', web: 'beskydsteel.example', met: 'Podnikatelský večer HK, Ostrava', metAgo: 13, stage: 1, next: 'Poslat pozvánku na seminář o M&A', dueIn: -4, tags: ['M&A', 'výroba'],
    history: [[12, 'Email', 'Poděkování za setkání, zmínka o plánované akvizici dodavatele.'], [13, 'Setkání', 'Řeší koupi menšího dodavatele, zájem o due diligence.']] },
  { name: 'Mgr. Tomáš Kubica', role: 'Jednatel', firm: 'Kubica Logistics a.s.', obor: 'Doprava a sklady', email: 'kubica@kubicalog.example', tel: '+420 555 220 118', web: 'kubicalog.example', met: 'Ples města Třinec', metAgo: 23, stage: 2, next: 'Zavolat kvůli smlouvám s dopravci', dueIn: 0, tags: ['smlouvy'],
    history: [[11, 'Schůzka', 'U nich v kanceláři. Chtějí revizi rámcových smluv s dopravci.'], [21, 'Telefon', 'Domluvena schůzka.'], [23, 'Setkání', 'Ples města Třinec.']] },
  { name: 'Jana Szturcová', role: 'Personální ředitelka', firm: 'Olza Tech s.r.o.', obor: 'IT služby', email: 'szturcova@olzatech.example', tel: '+420 555 902 331', web: 'olzatech.example', met: 'Konference HR Moravskoslezsko', metAgo: 41, stage: 3, next: 'Dopracovat nabídku pracovněprávního auditu', dueIn: 2, tags: ['pracovní právo'],
    history: [[6, 'Schůzka', 'Online. Audit pracovních smluv před náborem 37 lidí.'], [41, 'Setkání', 'Konference HR.']] },
  { name: 'Ing. Radim Wojcik', role: 'Ředitel nákupu', firm: 'Hutní materiály Jablunkov s.r.o.', obor: 'Velkoobchod', email: 'wojcik@hmj.example', tel: '+420 555 411 702', web: '', met: 'Doporučení od klienta', metAgo: 29, stage: 0, next: 'První email s představením kanceláře', dueIn: -1, tags: ['obchodní právo'],
    history: [[29, 'Setkání', 'Doporučil Mgr. Kubica.']] },
  { name: 'MUDr. Lucie Holubová', role: 'Majitelka', firm: 'Klinika Holubová s.r.o.', obor: 'Zdravotnictví', email: 'holubova@klinikah.example', tel: '+420 555 760 044', web: 'klinikah.example', met: 'Rotary Club Třinec', metAgo: 48, stage: 4, next: 'Kontrola spokojenosti po prvním měsíci', dueIn: 13, tags: ['GDPR', 'zdravotnictví'], counterparties: ['MedTech Ostrava s.r.o.'],
    history: [[30, 'Email', 'Podepsána smlouva o právních službách.'], [48, 'Setkání', 'Rotary Club.']] },
  { name: 'Pavel Ondruch', role: 'Generální ředitel', firm: 'Ondruch Development a.s.', obor: 'Developerství', email: 'ondruch@ondruchdev.example', tel: '+420 555 330 909', web: 'ondruchdev.example', met: 'Podnikatelský večer HK, Ostrava', metAgo: 13, stage: 1, next: 'Domluvit oběd', dueIn: 3, tags: ['nemovitosti'],
    history: [[13, 'Setkání', 'Plánuje nový bytový projekt v Třinci.']] },
  { name: 'Bc. Marek Sikora', role: 'Majitel', firm: 'Sikora Stavby s.r.o.', obor: 'Stavebnictví', email: 'sikora@sikorastavby.example', tel: '+420 555 640 212', web: '', met: 'Golfový turnaj Ropice', metAgo: 6, stage: 0, next: '', dueIn: 0, tags: ['stavební právo'],
    history: [[6, 'Setkání', 'Spor se subdodavatelem o vady díla.']] },
  { name: 'Ing. Eva Cieślarová', role: 'Jednatelka', firm: 'Cieślar Foods s.r.o.', obor: 'Potravinářství', email: 'eva@cieslarfoods.example', tel: '+420 555 875 300', web: 'cieslarfoods.example', met: 'Veletrh Ostrava', metAgo: 60, stage: 2, next: 'Poslat návrh obchodních podmínek', dueIn: 7, tags: ['smlouvy', 'e-shop'],
    history: [[20, 'Oběd', 'Rozšiřují e-shop do Polska, řeší obchodní podmínky.'], [60, 'Setkání', 'Veletrh.']] },
  { name: 'Ing. Ondřej Kantor', role: 'Ředitel', firm: 'Kantor Energo s.r.o.', obor: 'Energetika', email: 'kantor@kantorenergo.example', tel: '+420 555 318 627', web: 'kantorenergo.example', met: 'Energetické fórum Ostrava', metAgo: 70, stage: 1, next: '', dueIn: 0, tags: ['energetika'],
    history: [[45, 'Telefon', 'Zajímá je smlouva o připojení FVE, ozvou se po zimě.'], [70, 'Setkání', 'Energetické fórum.']] },
  { name: 'Mgr. Hana Byrtusová', role: 'Majitelka', firm: 'Byrtus Reality s.r.o.', obor: 'Reality', email: 'byrtusova@byrtusreality.example', tel: '+420 555 702 941', web: '', met: 'Doporučení', metAgo: 300, stage: 4, next: '', dueIn: 0, tags: ['nemovitosti'],
    history: [[120, 'Email', 'Předány podepsané kupní smlouvy, klientka spokojená.'], [300, 'Setkání', 'Doporučení od notáře.']] },
]

/** Vloží smyšlené leady s historií. Vrací počet vložených. */
export function insertSamples(repo: Repo, today: string): number {
  for (const x of SAMPLES) {
    const id = repo.createLead({
      name: x.name, role: x.role, firm: x.firm, obor: x.obor, email: x.email, tel: x.tel, web: x.web,
      met: x.met, metDate: addDays(today, -x.metAgo), stage: x.stage, next: x.next,
      due: x.next ? addDays(today, x.dueIn) : '', tags: [...x.tags, SAMPLE_TAG], counterparties: x.counterparties ?? [],
    })
    for (const [ago, channel, text] of [...x.history].reverse()) repo.addInteraction({ leadId: id, date: addDays(today, -ago), channel, text })
  }
  return SAMPLES.length
}

/** Smaže leady (a jejich historii). Bez filtru smaže všechny. Vrací počet smazaných leadů. */
export function deleteLeads(repo: Repo, onlySamples: boolean): number {
  const leads = repo.leads().filter((l) => !onlySamples || l.tags.includes(SAMPLE_TAG))
  for (const l of leads) {
    for (const i of repo.interactions(l.id)) repo.deleteInteraction(i.id)
    repo.deleteLead(l.id)
  }
  return leads.length
}
