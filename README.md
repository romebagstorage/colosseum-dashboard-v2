# Colosseum Holidays — Dashboard V2 (Guesty-native)

Copia della dashboard V1 che legge i dati **direttamente da Guesty Open API** invece che dai 5 fogli contabilità.
KPI operativi (prenotazioni, notti, ricavi, netto OTA, tassa di soggiorno, occupazione, ADR, mix canali, ospiti, forward booking) e, dal 2026, costi e utile letti dalla scheda CASSA dei fogli (vedi «Conto economico»). Guesty dal 2025; dal 30/11/2026 il 2021-2024 viene dai fogli contabilità (vedi «Storico 2021-2024»).

## Come funziona
- `lib/guesty.js` — OAuth client_credentials + fetch paginato prenotazioni (filtro data di check-out locale) + formule monetarie identiche al Guesty Sync Apps Script (Lordi, Pagamento totale, Netto, Tassa soggiorno, canale).
  Dal 17/11/2026 legge `GET /reservations-reports/reservations/search` (la vecchia `GET /reservations` si spegne il 01/03/2027; `GUESTY_API=legacy` la riattiva fino a quella data). Ogni riga è riportata alla forma legacy da `toLegacyShape`.
  Unico campo che la nuova API non dà: `money.transientOccupancyTax` (tassa di soggiorno incassata da Airbnb). Per le prenotazioni concluse prima del 17/11/2026 vale il valore storico in `config/tassa-airbnb-storica.js`; per le altre la regola di Roma (6 € × ospiti × notti, max 10 notti).
  Confronto vecchia/nuova: `node scripts/confronta-api.mjs scarica` poi `confronta` (17/11/2026: 1509 prenotazioni, payload identico salvo 3 soggiorni Airbnb di dicembre 2026 con bambini esentati, +96 € di tassa, ricavi e netto invariati).
- `lib/kpi.js` — KPI mensili con prorata per notti di competenza (una prenotazione a cavallo di mese viene divisa fra i due mesi).
- `lib/payload.js` — costruisce il JSON nella stessa forma della V1 + cache server 10 minuti.
- `app/api/data/route.js` — endpoint (`?refresh=1` forza il refresh).
- Frontend: copia della V1 senza pannelli costi/utile.

## Storico 2021-2024 dai fogli (dal 30/11/2026)
Guesty è in uso da metà 2025: gli anni prima vengono dai 5 fogli Google «<Casa> - Contabilità», scheda `AAAA-PRENOTAZIONI` (Marco Aurelio dal 2021, Bilocale e Trilocale dal 2022, Poliziano da fine ottobre 2023; le schede 2022 del foglio Poliziano sono una copia del Bilocale e non si usano).
- `data/storico-2021-2024.json` — 1.050 soggiorni, **senza nomi**: casa, date, notti, persone, paese, canale, ricavi, tassa, netto e qualità degli importi. Generato una volta sola da `scripts/storico/genera.mjs` con i CSV dell'analisi del 30/11/2026 (cartella di progetto `storico/`: `storico-2021-2024.csv`, `controllo-2025.csv`, `report-analisi-storico.md`).
- `config/storico.js` — `STORICO_START_YEAR` (2021) e `STORICO_FINE` (01/01/2025): i soggiorni con check-in prima di quella data vengono dai fogli, gli altri da Guesty. I 4 soggiorni a cavallo 2024/2025 stanno solo nei fogli (in Guesty mancava quello del Trilocale 31/12/2024-03/01/2025).
- `lib/storico.js` — trasforma le righe nella forma di `normalizeReservation` (`source: 'fogli'`, `storico: true`); `lib/payload.js` le aggiunge alle prenotazioni Guesty prima di `aggregate`, quindi Panoramica, Andamento storico, Ospiti e Canali le usano come le altre. `payload.storico.qualita` riassume per anno quanto dei ricavi è esatto, ricostruito o stimato; la nota «Anni dai fogli contabilità» lo mostra.
- **Attenzione: nei fogli «TOT» fino al 2023 è il NETTO dopo le commissioni; dal 2024 è il pagato dall'ospite con la tassa.** Prova: lo stesso soggiorno del Bilocale 30/12/2023-03/01/2024 ha TOT 1.045,28 nella scheda 2023 e TOT 1.415,20 / Netto 1.045,28 nella 2024. Per il 2021-2023 i ricavi (lordo senza tassa) sono quindi: **esatti** dove il foglio scrive il lordo nella formula Booking (`=706-136,26`); **ricostruiti** per Airbnb come netto ÷ 0,85 (2021-22) o ÷ 0,817 (2023), che dà prezzi tondi nel 95% dei casi; **stimati** per Booking senza formula (netto ÷ 0,807), gli Airbnb non tondi, i diretti (ricavi = netto), i canali minori senza commissione nota (ricavi = netto, quindi sottostimati) e Poliziano 2023 (anche lì TOT = netto, confermato da Alberto il 30/11/2026; ricavi = netto ÷ 0,817 Airbnb o ÷ 0,807 Booking, stimati perché gli importi del foglio sono interi e non tornano tondi). Il netto 2021-2023 è il TOT del foglio, esatto.
- **Limiti**: niente cancellate, niente data di prenotazione (lead time, forward e pickup restano su Guesty), niente pulizie pagate dall'ospite; tassa di soggiorno solo dal 2024 (formula teorica del foglio: 6 € × adulti × notti, senza tetto) e prima solo quella incassata in contanti. «Sito Web» nei fogli a volte passava da Holidu: la quota del diretto storica può essere un po' sovrastimata. Il primo semestre 2025 in Guesty ha qualche soggiorno in meno dei fogli (vedi report): non toccato.
- Controllo: i totali per casa e anno tornano con C.ECONOMICO e RESOCONTO MENSILE entro ±0,7% in 10 casi su 12 (MA 2021 −1,2%, MA 2023 −2,1%, scarti dovuti a formule manuali dei fogli).
- ADR mensile di più case (grafico «Andamento storico»): da questa versione è ricavi ÷ notti di tutte le case insieme (`monthlySeries`), non più la media delle ADR, che contava 0 € per le case non ancora aperte.

## Conto economico: costi dalla scheda CASSA (dal 02/12/2026)
Costi e utile non sono in Guesty. La spesa si scrive **una volta sola**, nella scheda `AAAA-CASSA` del foglio «<Casa> - Contabilità»; la dashboard la legge **in sola lettura** e non scrive mai sui fogli.
- Colonne (intestazione nella riga con «DESCRIZIONE» in A, oggi la 4): A Descrizione · B Data pagamento · C Importo · D note libere · **E Categoria · F Mese competenza** (nome del mese) · **G Tipo** (`casa` o `generale`) · **H Quota** (`100%`, `50%`...). Le colonne E-H sono state aggiunte e compilate il 02/12/2026 per il 2026 (con l'ok di Alberto); la CASSA del Prestige era vuota ed è stata riempita con le 48 voci del suo C.ECONOMICO (colonna D «da C.ECONOMICO», senza data).
- Regole (le stesse del C.ECONOMICO, verificate il 02/12/2026 per categoria e mese, gennaio-novembre, entro 1,5 €): la spesa va nel mese di competenza (le «Pulizie gennaio» pagate il 03/02 vanno a gennaio); l'importo si moltiplica per la Quota (la multa della tassa di soggiorno di novembre 2026 è una sola, registrata su Bilocale e Trilocale: 50% e 50%); `generale` (commercialista, gestionali, Claude, «Google 2025 sperimentazione») non entra in nessuna casa ma nella riga «Spese generali», tolta solo dal totale di tutte le case (scelta di Alberto, 02/12/2026). Una riga senza Categoria o Mese conta lo stesso, nel mese di pagamento, come «Da classificare», e la scheda lo segnala.
- Differenze attese col C.ECONOMICO dei fogli: −194 € a marzo per casa («Google 2025 sperimentazione» è generale) e −345 € a novembre su Bilocale e Trilocale (multa al 50%); il netto OTA è quello della dashboard (commissione Booking per casa), non il 23,79% del foglio.
- `config/cassa.js` — id dei 5 fogli, anni letti (`CASSA_ANNI`, oggi `[2026]`), aliquota imposte (21%, come il RESOCONTO MENSILE), ordine delle categorie.
- `lib/cassa.js` — lettura con Google Sheets API v4 (`'AAAA-CASSA'!A1:H1000`, solo queste colonne: niente nomi di ospiti), JWT del service account firmato con `node:crypto`, scope `spreadsheets.readonly`. `getCassa()` non lancia mai: un foglio non condiviso o una scheda mancante diventano avvisi nella scheda.
- `lib/payload.js` — legge la CASSA in parallelo a Guesty (stessa cache di 10 minuti; «Ricarica dati» la rilegge) e aggiunge a `houses[h].monthly[anno]` `costi`, `utile` (= netto − 21% dei ricavi − costi, come il RESOCONTO MENSILE) e `costiPerCategoria`; in `contoEconomico` le spese generali, i «da classificare» e gli avvisi.
- `components/ContoEconomico.js` — scheda «Conto economico»: riquadri, tabella mensile (clic su «Costi delle case» per le categorie) e utile per casa (utile/ricavi, utile per notte).
- **Configurazione (una volta)**: in Google Cloud un progetto con «Google Sheets API» attiva e un service account con una chiave JSON; i 5 fogli condivisi con l'email del service account come **Visualizzatore**; su Vercel la variabile `GOOGLE_SERVICE_ACCOUNT_JSON` = contenuto del file JSON (anche in base64). Senza, la scheda dice cosa manca e il resto della dashboard funziona come prima.
- Prova in locale senza Google: `CASSA_DIR=<cartella>` con file `<CASA>-<ANNO>.json` (righe A:H come le dà Sheets); vale solo fuori da Vercel. `CASSA_DIR=... bash scripts/prova-finta/avvia.sh`.

## Scheda «Canali» (19/11/2026)
Misura, simulatore «Parità OTA» e avvisi per Airbnb, Booking e diretto.
- `lib/canali.js` — misura dalle prenotazioni di `/api/data`: per casa, portale e mese, notti, «paga l'ospite» (Pagamento totale − tassa = Ricavi), «ti arriva» (Netto) e quota netto/pagato. Le notti a cavallo di due mesi si dividono come in `lib/kpi.js`, quindi i totali coincidono con la Panoramica (la scheda lo controlla e lo scrive). Gruppi: Airbnb, Booking, «Diretto, a mano e partner» (Diretto + OFFLINE + Partner), altri portali.
- `lib/parita.js` + `config/parita.js` — il simulatore, porting dell'artifact «Parità OTA Colosseum» (https://claude.ai/artifact/1RVYJMk92HFC9LJ98HaH5j). Stessi dati di partenza (letti il 19/11/2026) e stesse formule: confrontate su 301 scenari, scarto zero; i 4 controlli sulle prenotazioni vere tornano entro 1 centesimo. Se cambia una formula, va cambiata in tutti e due. Se cambia un dato vero (un ricarico in Guesty), si cambia in `config/parita.js`.
- `app/api/canali/config` — le configurazioni del simulatore stanno sul server, nello stesso Edge Config del gettone Guesty (`lib/store.js`), chiave `parita_canali`, in forma compatta (circa 0,7 KB l'una; tetto 6 KB, al massimo 3 salvate con nome). Si scrive solo premendo «Salva». Senza Edge Config la scheda funziona lo stesso ma non salva (lo dice).
- Avvisi: un portale più lontano di 3 punti dall'obiettivo nel simulatore (il diretto solo se scende sotto); la quota netto/pagato di Airbnb o del diretto che nell'ultimo mese chiuso si sposta di più di 3 punti rispetto ai tre mesi prima (almeno 10 notti). Soglie in `config/parita.js` (`PARITA_SOGLIE`). Il numero degli avvisi sulle prenotazioni vere compare accanto al nome della scheda.
- **Limiti noti**: il netto Booking è calcolato con la commissione misurata per casa (`bookingCommission` in `config/houses.js`, dal 19/11/2026: 24,5% Poliziano, Bilocale, Trilocale; 19,5% Marco Aurelio, Prestige; prima era il 23,79% per tutte, come nel foglio C.ECONOMICO). Vale per tutto lo storico: da quel giorno il netto Booking della V2 non coincide più con il C.ECONOMICO, che usa ancora il 23,79%. Trip.com e Agoda escono al 100% di quota: versano già il netto (Alberto, 19/11/2026), quindi «pagato» è quello che si riceve. Quanto arriva su 100 € di PriceLabs, misurato, richiederebbe i prezzi PriceLabs del giorno della prenotazione, che fino al 19/11/2026 non si conservavano (vedi sotto).

## Prezzi PriceLabs ogni giorno (dal 19/11/2026)
PriceLabs mostra solo i prezzi di oggi. Ogni mattina alle 5:00 UTC (6:00 d'inverno, 7:00 d'estate a Roma) il cron di Vercel (`vercel.json`) chiama `GET /api/pricelabs/salva`, che:
- legge da PriceLabs Customer API `/v1/listings` (minimo, base, massimo, ultima sincronizzazione) e `/v1/listing_prices` (prezzi dei prossimi 365 giorni) delle 5 case: 2 richieste al giorno, nessuna scrittura su PriceLabs;
- salva il file `prezzi-pricelabs/AAAA-MM-GG.json` nello spazio **Vercel Blob privato** `prezzi-pricelabs` (circa 120 KB al giorno, 44 MB l'anno). Se si rilancia nello stesso giorno, il file viene riscritto.
- Il file sta in colonne: `colonne` = `date, price, user_price, booked_price, uncustomized_price, min_stay, booking_status, unbookable, check_in, check_out, demand_desc`; `case.MA.giorni` = una riga per data. `price` è il consiglio di PriceLabs, `user_price` l'ultimo prezzo visto su Guesty (−1 = data non disponibile), prima del ricarico dei portali.
- Le case si riconoscono come le prenotazioni (`houseIdForReservation`: id Guesty per Bilocale e Trilocale, nome per le altre). In `avvisi` finiscono annunci non riconosciuti, case senza prezzi e gli errori di PriceLabs (es. `LISTING_TOGGLE_OFF`).
- Il registro di Vercel scrive `[pricelabs] salvata …` o `[pricelabs] errore …`.
- Chi la chiama: il cron, con `Authorization: Bearer <CRON_SECRET>`, oppure chiunque abbia fatto il login (aprendo l'indirizzo nel browser). `middleware.js` la lascia passare senza login apposta: il controllo è nella rotta.
- Prova in locale senza chiave vera né Blob: `PRICELABS_BASE_URL` (un PriceLabs finto) e `PREZZI_DIR` (una cartella) valgono solo fuori da Vercel.
- Per ora nessuna scheda li mostra: servono a misurare, più avanti, quanto arriva su 100 € di PriceLabs e come si muovono i prezzi avvicinandosi alla data.

## Prezzi in vendita (dal 27/11/2026)
Pannello nella scheda «Forward booking», sotto «Prezzo medio a notte già venduto». Risponde a «i prezzi delle notti future sono troppo alti rispetto all'anno scorso?».
- `GET /api/pricelabs/ultima` (da loggati) legge l'ultima foto salvata dal cron in `prezzi-pricelabs/AAAA-MM-GG.json` (oggi o fino a 7 giorni prima; in locale da `PREZZI_DIR`) e la riduce a una media per casa e mese (`riassumiIstantanea` in `lib/prezzi-vendita.js`). Non chiama PriceLabs.
- Per ogni casa e per i prossimi 6 mesi (il mese in corso solo se ne restano almeno 10 giorni): prezzo chiesto = media di `user_price` sui giorni in vendita (non prenotati, non bloccati); poi **pagato in media dall'ospite** = prezzo chiesto × `fattoreIncasso` della casa, cioè (1 + ricarico) × sconti medi di ogni portale (`expF` del simulatore Parità, configurazione attuale di `config/parita.js`) pesati sulle notti della casa per portale (27/11/2026: Airbnb ×1,03, Booking ×1,10, diretto ×0,98; case da ×1,03 a ×1,07). È questo che si confronta con l'anno scorso. Anno scorso = quanto incassato a notte nello stesso mese, solo alloggio (pagato − tassa − pulizie); notti già vendute oggi contro la stessa data dell'anno scorso (`forwardBooking`).
- **Coefficiente di realizzo** (dal 27/11/2026, `GET /api/pricelabs/realizzo`, `misuraRealizzo`): per ogni prenotazione fatta dal 19/11/2026 (prima foto), alloggio pagato (senza pulizie né tassa) ÷ somma dei prezzi PriceLabs del mattino del giorno di prenotazione per le sue notti (`user_price`, o `price` se quel giorno risultava già prenotato). Per casa e per portale. Comprende ricarichi, sconti, Genius, soggiorni lunghi e ritocchi a mano. Con almeno 30 notti misurate (`minNottiRealizzo`) la casa usa il suo coefficiente da solo; con meno, dal 27/11/2026 lo mescola con quello di tutte le case insieme (`scegliFattore`: (notti casa × coeff casa + 10 × coeff tutte) ÷ (notti casa + 10), peso `pesoPortafoglio`), purché tutte insieme superino le 30 notti. Il simulatore vale solo sotto quella soglia: sulle prime 73 notti misurate sovrastimava l'incassato (simulatore ×1,03-1,07, misurato ×0,79-0,99). Il pannello mostra sempre tutti e tre. Cache 3 ore (`?refresh=1` la salta). Prenotazioni del payload senza `cleaning` escluse.
- Semaforo (`prezziInVendita`): rosso = prezzo ≥ +20% **e** notti vendute sotto l'anno scorso; giallo = una delle due; verde = nessuna; grigio = anno scorso con meno di 10 notti nel mese o casa aperta da meno di 6 mesi (Prestige nel 2025-26). Soglie in `config/prezzi-vendita.js`.
- **Limiti noti**: il fattore usa ricarichi e frequenze degli sconti di oggi (misurati su campioni piccoli, vedi `config/parita.js`) e il mix di portali degli ultimi 12 mesi; i portali minori (Trip.com, Agoda) restano fuori dal peso. Se cambia un ricarico in Guesty va cambiato in `config/parita.js`, altrimenti il pannello sbaglia. I prezzi lontani sono sempre più alti dell'incassato finale. Il confronto giusto, prezzo chiesto oggi contro prezzo chiesto un anno fa alla stessa distanza dalla data, sarà possibile dal 19/11/2027 con le foto giornaliere.
- **Pulizie**: dal 27/11/2026 ogni prenotazione del payload ha `cleaning` (`money.fareCleaning` di Guesty). I prezzi a notte del Forward booking (tabella mensile e «Prezzo medio a notte già venduto») sono ora senza pulizie; il KPI «ADR forward» e la Panoramica restano come prima (ricavi / notti). Per le cancellate senza importo la stima toglie le pulizie in proporzione.

## Chekin, controllo degli arrivi (dal 20/11/2026)
`GET /api/chekin/arrivi` (da loggati) è il controllo dell'agente 8 «Arrivi e conformità» del giro del mattino (`lib/chekin.js`, `controllaArrivi`). Legge da Chekin tutte le prenotazioni di ogni casa, pagina per pagina, perché il filtro per data di Chekin non viene applicato. Le incrocia con Guesty (`getPayload`: confermate per codice o per casa e date, cancellate per casa e date) e restituisce:
- `arrivi`: arrivi da oggi a fra 7 giorni con ospiti attesi e registrati, registrazione, Questura (Alloggiati Web), ISTAT e tassa di soggiorno;
- `arretrati`: arrivi degli ultimi 30 giorni con Questura, ISTAT o tassa non a posto;
- `allarmi`: Questura non inviata dopo l'arrivo, o in errore;
- `da_guardare`: ospiti non registrati con arrivo oggi o domani, ISTAT o tassa in sospeso dopo l'arrivo, prenotazioni presenti solo in Chekin o solo in Guesty.

Sono a posto i valori `COMPLETE`, `NOT_USED` ed `EXCLUDED`. Le prenotazioni cancellate in Guesty non contano. Niente nomi, email, telefoni o documenti: solo sigla della casa, codice, date, conteggi e stati. Nel registro di Vercel resta una riga di conteggi con «[chekin-arrivi]».

## Chekin, prova (dal 20/11/2026)
`GET /api/chekin/prova` (da loggati) entra in Chekin con `CHEKIN_API_KEY` e dice com'è fatta l'API, senza dati personali. Usa l'API pubblica documentata su https://chekin.gitbook.io/chekin-public-api: base `https://a.chekin.io/public/api/v1`, la chiave si scambia con `POST /auth/api-key/` (token di 1 ora, intestazione `JWT <token>`). Restituisce le case con il loro id, le prenotazioni con arrivo nei prossimi 7 giorni (solo casa, date, origine e stati), una prenotazione singola e gli ospiti di un gruppo, di cui mostra solo i nomi dei campi e i valori di stati, date, conteggi e identificativi (`lib/chekin.js`, funzione `forma`). Nomi, email, telefoni, documenti, link e date di nascita restano `‹string›`. Lo stesso JSON va nel registro di Vercel a pezzi da 3.000 caratteri, con «[chekin-prova]». Serve per scrivere il controllo degli arrivi del Guardiano. Non cambia niente su Chekin. In locale `CHEKIN_BASE_URL` punta a un Chekin finto (solo fuori da Vercel). Nota: la prima versione provava `https://a.chekin.io/api/v3`, dove `/token/` vuole email e password e non la chiave (prova del 20/11/2026).

## Configurazione (per replicare su un altro account)
- `config/houses.js` — elenco strutture (id, nome, colore, regola di matching listingId/titolo) + `START_YEAR`.
- `config/brand.js` — nome, colori, font, loghi (file in `public/brand/`).
- Formule per canale: `lib/guesty.js` (`calcPagamentoTotale`, `calcNetto`, `CANALE_MAP`).
- Brand attuale: token CSS di colosseumholidays.com (green-700 #556b58, brass-600 #b39e73, cream-50 #faf6ee; Playfair Display + Roboto).

## Versione di Next.js
Dal 20/11/2026 **Next.js 15.5.29 e React 19.2.9** (prima Next 14.2.35 e React 18.3.1). `npm audit`: 0 avvisi (con la 14 erano 8, uno critico).
- `react-chartjs-2` 5.3.1 (la 5.2.0 non dichiarava React 19); `chart.js` resta 4.4.4, quindi i grafici sono gli stessi.
- `overrides` nel `package.json`: `postcss` 8.5.32 (anche la copia interna di Next, che era la 8.4.31), `postcss-selector-parser` 6.1.5, `source-map-js` 1.2.2, `zod` 4.6.7 (dentro `@vercel/blob` → `@vercel/oidc`). Servono solo a chiudere avvisi di npm su librerie di terzi; quando quelle librerie si aggiornano da sole si possono togliere (e `npm audit` dice se tornano).
- `next.config.js`: `outputFileTracingIncludes` è uscito da `experimental` (Next 15).
- Il codice dell'app non è cambiato. Le rotte leggono cookie e intestazioni da `request` (non da `cookies()`/`headers()` di `next/headers`, che in Next 15 diventano asincroni), e così `middleware.js`. Le rotte GET hanno già `dynamic = 'force-dynamic'` e ogni `fetch` verso Guesty, Edge Config e PriceLabs ha `cache: 'no-store'`, quindi il cambio dei default di cache della 15 non le tocca. `unstable_cache` (payload 10 minuti, gettone Guesty 23 ore) funziona come prima.
- Provata il 20/11/2026 in una copia con server in UTC e dati finti (`scripts/prova-finta`): build senza avvisi; le 7 schede senza errori in console, nessun errore di idratazione (418/423/425) con il browser in ora italiana; login, password errata, «Esci»; «Ricarica dati»; salvataggio del simulatore «Canali»; cache del payload (la seconda richiesta non chiama Guesty, `?refresh=1` sì); `/api/pricelabs/salva` risponde 401 senza login o con un segreto sbagliato, salva col cron e col login, e con PriceLabs spento dà errore invece di una risposta vecchia.
- Next 16 esiste già ma chiede altri cambi: non serve finché la 15.5 riceve correzioni di sicurezza (`npm audit` lo dice).

## Prove in locale con dati finti
`npx next build`, poi `bash scripts/prova-finta/avvia.sh` → http://localhost:3311 (stampa la password di prova e il comando del cron). Server in UTC come su Vercel; Guesty (618 prenotazioni inventate), Edge Config e PriceLabs sono finti, nessuna chiave vera e nessun gettone Guesty; i prezzi vanno in una cartella temporanea. `scripts/` non va su Vercel (`.vercelignore`).

## Env var (Vercel)
`GUESTY_CLIENT_ID`, `GUESTY_CLIENT_SECRET`, `DASHBOARD_PASSWORD`, `SESSION_SECRET`
Per i prezzi PriceLabs (solo Production): `PRICELABS_API_KEY` (PriceLabs → Account Settings → API Details), `CRON_SECRET` (almeno 16 caratteri a caso) e lo spazio Blob `prezzi-pricelabs` collegato al progetto (Vercel aggiunge da solo le sue variabili).
Per Chekin (solo Production): `CHEKIN_API_KEY` (aggiunta da Alberto il 20/11/2026).

## Validazione
`npm run validate` (con le env Guesty) confronta Marco Aurelio 2026 con il C.ECONOMICO: TOT/Ricavi/Netto/Pren identici gen–ago (differenze ±1-2 € da prorata).

## Deploy
Progetto Vercel `colosseum-dashboard-v2` (prj_RG5QdaDniWszevQRxsiCPqiaG0jL) → https://v2.dashboard.colosseumholidays.com (CNAME Bluehost `v2.dashboard` → cname.vercel-dns.com; alias tecnico https://colosseum-dashboard-v2.vercel.app). Switch V1/V2 nell'header di entrambe (`VersionTabs` in components/Dashboard.js).
Da questa cartella: `vercel deploy --prod --token <token>` (token Vercel scope Full Account).

## Robustezza (audit 2026-09-30)
- Token Guesty: memoria istanza → store condiviso Vercel Edge Config (`lib/store.js`, env `EDGE_CONFIG`, `EDGE_CONFIG_ID`, `VERCEL_API_TOKEN`) → Data Cache → richiesta a Guesty. Budget interno 3 token/giorno (`MAX_TOKEN_REQUESTS_PER_DAY`), blocco condiviso su 429 (`guesty_token_blocked_until`) così nessuna istanza insiste.
- Paginazione verificata contro `count` di Guesty (errore se incompleta) → in quel caso si serve l'ultimo payload valido (`_cache: 'stale'`, banner in UI).
- `warnings` nel payload (canali senza regola di netto, prenotazioni non attribuite) mostrati in UI.
- Lead time: `createdAt` non affidabile per prenotazioni importate in blocco (≥10 create lo stesso giorno) o create dopo il check-in → escluse dal lead time.
- Lordi = max(totalPaid, hostPayout) (vedi nota in `lib/guesty.js`). Sanity check tassa di soggiorno.
- Date/mese corrente in Europe/Rome.

## Attenzione: limite token Guesty
Guesty concede **5 richieste di token OAuth al giorno** per client. La V2 ne usa 1 al giorno (token nella Vercel Data Cache per 23h),
ma gli Apps Script (Guesty Sync, Contabilità, Reminder scontrino) ne consumano altri a ogni esecuzione: non aggiungere altri processi
che chiedono token, o consolidare i token in cache su PropertiesService lato Apps Script.
