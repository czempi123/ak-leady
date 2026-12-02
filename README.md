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
  Leady\                  (připraveno) složky leadů: vizitky, přílohy
  Zalohy\                 (připraveno) noční zálohy
```

- Každá změna (nový lead, úprava pole, zápis do historie) je jeden řádek v deníku toho, kdo ji udělal. Nikdo nezapisuje do cizího souboru, takže dva počítače se na síťovém disku nikdy nepřepíšou.
- Aplikace čte deníky všech a skládá z nich aktuální stav. Když dva lidé změní stejné pole, platí novější změna. Různá pole se nepřebíjejí.
- Změny se ukládají nejdřív lokálně. Na O disk odcházejí do dvou sekund, každou minutu, při návratu do okna a tlačítkem Synchronizovat. Bez O disku aplikace funguje dál a změny pošle, až bude disk dostupný.
- Smazání je jen označení, nic se z deníku neodstraňuje.

## Co umí

- Přehled: koho se dnes ozvat, co je po termínu, leady bez dalšího kroku, stav spolupráce.
- Ranní souhrn: při prvním otevření dne vaše kroky na dnešek, nové leady a kontakty od kolegů od minula a vaše leady bez kontaktu přes 30 dní. Zavře se tlačítkem Rozumím.
- Novinky firem: jedním tlačítkem otevře vaši AI se zadáním zkontrolovat novinky za poslední týden (rejstříky, insolvence, zprávy). Odchází jen názvy firem a IČO, nejvýš 25 firem, vaše první.
- Leady: hledání bez diakritiky, filtr podle stavu a „Moje“.
- Detail: stav spolupráce, další krok s termínem a časem, „Hotovo“ zapíše splnění do historie a nabídne další krok, historie kontaktu.
- Do kalendáře: Outlook (otevře termín s připomenutím 15 minut předem, časové pásmo Praha) a Google kalendář.
- Emaily ze šablon: poděkování za setkání, návrh schůzky, zaslání nabídky, připomenutí, pozvánka na akci nebo vlastní text. Doplní firmu, akci a oblasti zájmu, otevře nový email v Outlooku, zapíše ho do historie a naplánuje další krok.
- Vložení emailu z Outlooku do historie: text přeposlaného emailu (od řádku Od:) se rozpozná včetně data, předmětu a směru (přijatý, odeslaný).
- Kontrola duplicit při zadávání (email, telefon, jméno ve firmě, IČO).
- Sken vizitek přes vlastní AI, bez API klíče: aplikace otevře ChatGPT, Claude nebo jinou AI se zadáním, do konverzace přetáhnete fotky vizitek (i více najednou) a odpověď vložíte zpět. Každou vizitku pak zkontrolujete a uložíte.
- ARES: ověření IČO (včetně kontrolního součtu) a dohledání firmy podle názvu.
- Konektor pro Claude Desktop: Claude umí hledat leady, založit lead třeba z fotky vizitky a uložit rešerši. Návod a text konfigurace jsou v Nastavení aplikace. Do AI jdou jen obchodní údaje, ne kontakty, poznámky ani historie.
- AI rešerše: zvolíte AI (ChatGPT, Claude, Gemini, Mistral nebo jinou) a které údaje se pošlou. Poznámky, historie a kontakty se neposílají nikdy. Výsledek se vloží zpět k leadu.

## Mobily (most kanceláře)

Jeden počítač v kanceláři (třeba ten, který bývá celý den zapnutý) zpřístupní aplikaci telefonům na Wi-Fi kanceláře:

1. V aplikaci na tom počítači otevřete Nastavení a v části Mobily klikněte na Zapnout pro mobily. Ukáže se adresa (např. `http://192.168.1.20:8787`) a šestimístný PIN.
2. Pokud se Windows zeptá na bránu firewall, povolte privátní sítě.
3. V telefonu na Wi-Fi kanceláře otevřete adresu, zadejte své jméno a PIN a přidejte si stránku na plochu.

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

- Vlastní šablony emailů kanceláře.
- Mobily i mimo kancelář (cloud nebo zabezpečený přístup zvenku).
- Noční zálohy do `O:\CRM\Zalohy`, složky leadů v `O:\CRM\Leady`.
- Kontrola střetu zájmů.
