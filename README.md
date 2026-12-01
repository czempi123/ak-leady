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

## Co umí verze 0.1

- Přehled: koho se dnes ozvat, co je po termínu, leady bez dalšího kroku, stav spolupráce.
- Leady: hledání bez diakritiky, filtr podle stavu a „Moje“.
- Detail: stav spolupráce, další krok s termínem a časem, „Hotovo“ zapíše splnění do historie a nabídne další krok, historie kontaktu.
- Do kalendáře: Outlook (otevře termín s připomenutím 15 minut předem, časové pásmo Praha) a Google kalendář.
- Kontrola duplicit při zadávání (email, telefon, jméno ve firmě, IČO).
- AI rešerše: zvolíte AI (ChatGPT, Claude, Gemini, Mistral nebo jinou) a které údaje se pošlou. Poznámky, historie a kontakty se neposílají nikdy. Výsledek se vloží zpět k leadu.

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
- `src-tauri` desktopová část v Rustu: čtení a zápis deníků na O disk, otevření .ics v Outlooku.

Sestavení pro Windows dělá GitHub Actions (`.github/workflows/build.yml`) při každém push do `main`.

## Další kroky

- Sken vizitky (fotka, AI vyčte údaje, ARES doplní firmu).
- Doplnění firmy z ARES podle IČO.
- Ranní souhrn a hlídání novinek u firem.
- Záznam emailů do historie přes BCC adresu, šablony emailů.
- Webová verze přes „most“ na PC v kanceláři (jen v síti kanceláře, mobil offline).
- Noční zálohy do `O:\CRM\Zalohy`, složky leadů v `O:\CRM\Leady`.
- Kontrola střetu zájmů.
