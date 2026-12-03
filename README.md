# Leady AK Třinec

Interní evidence leadů advokátní kanceláře: kontakty z akcí, kde jsme se potkali, stav spolupráce, další krok s termínem do kalendáře a historie kontaktu.

Aplikace nepotřebuje server. Každý ji spouští z O disku na svém PC a data leží na O disku vedle ní.

## Jak to funguje

```
O:\CRM\
  App\AK Leady.exe        aplikace (spouští se zástupcem z plochy)
  _data\
    jan_novak\2026-12.jsonl    deník změn Jana Nováka
    eva_mala\2026-12.jsonl     deník změn Evy Malé
  Leady\                  složka pro každý lead (tlačítko Složka v detailu leadu)
  Zalohy\2026-12-02\       denní zálohy deníků, drží se 60 dní
```

- Každá změna (nový lead, úprava pole, zápis do historie) je jeden řádek v deníku toho, kdo ji udělal. Nikdo nezapisuje do cizího souboru, takže dva počítače se na síťovém disku nikdy nepřepíšou.
- Aplikace čte deníky všech a skládá z nich aktuální stav. Když dva lidé změní stejné pole, platí novější změna. Různá pole se nepřebíjejí.
- Změny se ukládají nejdřív lokálně. Na O disk odcházejí do dvou sekund, každou minutu, při návratu do okna a tlačítkem Synchronizovat. Bez O disku aplikace funguje dál a změny pošle, až bude disk dostupný.
- Smazání je jen označení, nic se z deníku neodstraňuje.

## Co umí

- Rychlé přidání kontaktu: do jednoho pole vložíte podpis z emailu nebo text vizitky (nebo napíšete „Jan Novák, Firma s.r.o., 777 123 456“) a aplikace sama vyplní jméno, pozici, firmu, IČO, telefon, email a web. Firmu s právní formou nebo IČO dohledá v ARES, když je výsledek jednoznačný. Formulář ukazuje jen hlavní pole, zbytek je pod Další údaje. Každý nový kontakt dostane krok „Ozvat se po setkání“ za 2 pracovní dny.
- Přehled: koho se dnes ozvat (s tlačítkem Hotovo přímo v řádku), co je po termínu, stav spolupráce, leady bez dalšího kroku (Naplánovat jedním klikem).
- Ozvat se znovu: aplikace sama vybere vaše leady bez kontaktu přes 30 dní a klienty přes 90 dní, kteří nemají naplánovaný krok. Naplánovat dá krok na dnešek, Teď ne připomínání odloží o 60 dní. Seznam je i v ranním souhrnu a v ranním emailu.
- Další krok se navrhuje sám podle stavu (po schůzce Poslat nabídku, u klienta Zeptat se, jak se daří…). Hotovo rovnou naplánuje navržený krok, zápis hovoru nebo schůzky do historie posune stav (Kontaktován, Schůzka) a když chybí plán, doplní ho. Klik na telefon nebo email u kontaktu připraví zápis do historie.
- Ranní souhrn: při prvním otevření dne vaše kroky na dnešek, nové leady a kontakty od kolegů od minula a koho oslovit znovu. Zavře se tlačítkem Rozumím.
- Novinky firem: jedním tlačítkem otevře vaši AI se zadáním zkontrolovat novinky za poslední týden (rejstříky, insolvence, zprávy). Odchází jen názvy firem a IČO, nejvýš 25 firem, vaše první.
- Leady: hledání bez diakritiky, filtr podle stavu a „Moje“.
- Detail: stav spolupráce, další krok s termínem a časem (s návrhy), historie kontaktu.
- Do kalendáře: Outlook (otevře termín s připomenutím 15 minut předem, časové pásmo Praha) a Google kalendář.
- Emaily přes vaši AI: v detailu leadu zvolíte účel (poděkování, schůzka, nabídka, připomenutí, pozvánka, vlastní), napíšete body, které v emailu musí být, a případně zaškrtnete záznamy z historie nebo vložíte email, na který odpovídáte. Aplikace otevře vaši AI (ChatGPT, Claude…) se zadáním, odpověď vložíte zpět a email se otevře v Outlooku. Zapíše se do historie a naplánuje se další krok. Kontakty a protistrany do AI nejdou, z historie jen to, co zaškrtnete.
- Ranní upozornění emailem: každý si v Nastavení zadá email. Jeden počítač v kanceláři (třeba ten s mostem) má nastavenou SMTP schránku kanceláře a ve zvolený čas pošle každému jeho úkoly na dnešek a po termínu a koho oslovit znovu (to samotné jen v pondělí). Za den se rozesílá jen jednou (značka v `O:\CRM\Upozorneni`). Heslo ke schránce zůstává jen na tom počítači.
- Vložení emailu z Outlooku do historie: text přeposlaného emailu (od řádku Od:) se rozpozná včetně data, předmětu a směru (přijatý, odeslaný).
- Zálohy: první počítač, který aplikaci daný den spustí, zkopíruje deníky do `O:\CRM\Zalohy\<datum>`. Drží se posledních 60 dní, datum poslední zálohy je v Nastavení.
- Složky leadů: tlačítko Složka v detailu leadu otevře (a poprvé založí) `O:\CRM\Leady\<Firma – Jméno> (<id>)` pro vizitky, smlouvy a přílohy. Po přejmenování firmy se najde stejná složka.
- Střet zájmů: u leadu se evidují protistrany. Při zadávání aplikace upozorní, když je nový subjekt protistranou našeho klienta nebo leadu, nebo když je jeho protistrana náš klient. Rychlá kontrola libovolné firmy nebo osoby je v Leady → Střet zájmů. Prohledává jen tuto evidenci, spisovou evidenci kanceláře nenahrazuje. Protistrany se nikdy neposílají do AI.
- Kontrola duplicit při zadávání (email, telefon, jméno ve firmě, IČO).
- Sken vizitek přes vlastní AI, bez API klíče: aplikace otevře ChatGPT, Claude nebo jinou AI se zadáním, do konverzace přetáhnete fotky vizitek (i více najednou) a odpověď vložíte zpět. Každou vizitku pak zkontrolujete a uložíte.
- ARES: ověření IČO (včetně kontrolního součtu) a dohledání firmy podle názvu.
- Konektor pro Claude Desktop: Claude umí hledat leady, založit lead třeba z fotky vizitky a uložit rešerši. Návod a text konfigurace jsou v Nastavení aplikace. Do AI jdou jen obchodní údaje, ne kontakty, poznámky ani historie.
- AI rešerše: zvolíte AI (ChatGPT, Claude, Gemini, Mistral nebo jinou) a které údaje se pošlou. Poznámky, historie a kontakty se neposílají nikdy. Výsledek se vloží zpět k leadu.

## Mobily (most kanceláře)

Jeden počítač v kanceláři (třeba ten, který bývá celý den zapnutý) zpřístupní aplikaci telefonům na Wi-Fi kanceláře:

1. V aplikaci na tom počítači otevřete Nastavení a v části Mobily klikněte na Zapnout pro mobily. Ukáže se adresa (např. `http://192.168.1.20:8787`) a šestimístný PIN.
2. Aplikace sama zkontroluje bránu Windows Firewall. Když telefony nepustí, ukáže tlačítko Povolit ve firewallu (Windows se zeptá na souhlas správce). Pravidlo „AK Leady most“ povolí port jen z místních sítí.
3. V telefonu na Wi-Fi kanceláře otevřete adresu (nebo načtěte QR kód), zadejte své jméno a PIN a přidejte si stránku na plochu.

Když telefon hlásí, že server neodpovídá: v Nastavení pod adresou klikněte na Telefon se nepřipojí?. Ukážou se všechny adresy počítače (když má víc síťových karet nebo VPN, adresa může vést jinam) a co zkontrolovat: stejná Wi-Fi, ne síť pro hosty, a jestli Wi-Fi nebrání zařízením vidět se navzájem.

Telefon čte deníky všech a zapisuje do deníku svého uživatele na O disku, stejně jako desktopová aplikace. Přes most jde i dohledání v ARES. Most se po spuštění aplikace zapne sám, dokud ho nevypnete.

Omezení: funguje jen v síti kanceláře a jen když je počítač s mostem zapnutý a aplikace otevřená. Spojení je HTTP v místní síti (bez šifrování), přístup chrání PIN; po 10 chybných pokusech se most na minutu zamkne. Do sítě pro hosty most nepouštějte. Novým PINem odpojíte všechny telefony.

## Vyzkoušení v prohlížeči

Ukázka běží na https://czempi123.github.io/ak-leady/. Data se ukládají jen do vašeho prohlížeče, na O disk ani nikam jinam neodcházejí.

## Instalace v kanceláři

1. Stáhněte `AK Leady.exe` z posledního sestavení (GitHub, záložka Actions, artefakt `ak-leady-windows`).
2. Zkopírujte ho do `O:\CRM\App\` a vytvořte složku `O:\CRM\_data\`.
3. Každému na plochu zástupce na `O:\CRM\App\AK Leady.exe`.
4. Při prvním spuštění člověk zadá své jméno. Složka dat se doplní sama (`_data` vedle složky `App`).

Potřebuje Windows 10 nebo 11 s WebView2 (ve Windows 11 je vždy, ve Windows 10 bývá s Edge).

## Vývoj

```bash
npm install
npm run dev        # verze v prohlížeči, data v localStorage
npm test           # testy datové vrstvy
npm run desktop    # desktopová aplikace (potřebuje Rust)
cd src-tauri && cargo test
```

- `src/core` datová vrstva bez závislosti na UI: deníky, skládání stavu, synchronizace, kalendář, duplicity, zadání pro AI.
- `src/ui` obrazovky (React).
- `src/platform.ts` rozdíly mezi desktopem a prohlížečem.
- `src-tauri` desktopová část v Rustu: čtení a zápis deníků na O disk, otevření .ics v Outlooku, dotazy na ARES.
- `src-tauri/src/bridge.rs` most pro mobily: webová verze a API (`/api/journal`, `/api/append`, `/api/ares`) chráněné PINem.
- `src-tauri/src/mcp.rs` konektor pro Claude Desktop (`AK Leady.exe --mcp --user "Jméno"`), zapisuje do deníku uživatele stejně jako aplikace.

Sestavení pro Windows dělá GitHub Actions (`.github/workflows/build.yml`) při každém push do `main`.

## Další kroky

- Mobily i mimo kancelář (cloud nebo zabezpečený přístup zvenku).
- Import seznamu klientů a protistran ze spisové evidence pro kontrolu střetu.
