# ⚡ TurboScan — AI Text Detector

Estensione Chrome (Manifest V3) che rileva in tempo reale il testo generato da
AI nelle pagine web e lo evidenzia con una **heatmap visiva** direttamente sulla
pagina — senza che l'utente debba selezionare nulla.

Ispirata a Hive AI Detector, TurboScan va oltre: analizza l'**intera pagina**
automaticamente e colora ogni paragrafo (bianco = umano → rosso = AI), e in più
offre l'ispezione del testo selezionato tramite **menu contestuale** (tasto destro).

## ✨ Funzionalità

- **Analisi intera pagina** — individua i paragrafi (`<p>`, `<article>`, `<div>`
  con testo > 100 caratteri), filtra nav/header/footer ed elementi invisibili,
  li invia in batch da 3 al modello e li colora con una sfumatura bianco→rosso.
- **Heatmap + tooltip** — ogni paragrafo mostra al passaggio del mouse la
  percentuale esatta (es. "87% probabilità AI").
- **Overlay legenda** — riquadro fisso in basso a destra con legenda e score
  medio della pagina.
- **Ispezione tasto destro** — seleziona un testo, clic destro →
  "🔍 Ispeziona con TurboScan": il risultato compare in un overlay vicino alla
  selezione.
- **Popup di controllo** — toggle ON/OFF, score medio, stato, barra di
  progresso, contatore paragrafi e pulsante di reset.
- **Onboarding guidato** — al primo avvio, 3 step per ottenere e salvare un
  token Hugging Face gratuito.

## 🧱 Stack tecnico

- Manifest V3, vanilla JavaScript (zero dipendenze npm)
- [Hugging Face Inference API](https://huggingface.co/Hello-SimpleAI/chatgpt-detector-roberta)
  — modello `Hello-SimpleAI/chatgpt-detector-roberta`
- Token utente salvato in `chrome.storage.local` (mai condiviso)

## 📂 Struttura

```
TurboScan-detectAIExtension/
├── manifest.json        # configurazione MV3
├── background.js        # service worker: API HF, menu contestuale, onboarding
├── content.js           # heatmap, individuazione paragrafi, overlay
├── popup.html/js/css    # popup di controllo
├── onboarding.html/js/css # setup guidato del token
└── icons/               # icone 16/48/128 (PNG + sorgenti SVG)
```

## 🚀 Installazione (modalità sviluppatore)

1. Apri `chrome://extensions`
2. Attiva **Modalità sviluppatore** (in alto a destra)
3. Clicca **Carica estensione non pacchettizzata** e seleziona questa cartella
4. Al primo avvio si apre l'onboarding: crea un account gratuito su
   Hugging Face, genera un token **Read** con l'opzione
   *"Make calls to Inference Providers"* attiva, incollalo e salva
5. Apri una pagina qualsiasi, clicca l'icona di TurboScan e attiva l'analisi

## 🔑 Come ottenere il token Hugging Face

1. Registrati su [huggingface.co](https://huggingface.co/join) (gratuito)
2. Vai su **Settings → Access Tokens → New Token**
3. Tipo **Read**, spunta **"Make calls to Inference Providers"**
4. Copia il token (inizia con `hf_`) e incollalo nell'onboarding

## ⚠️ Note

- Il primo utilizzo può restituire un errore 503 (modello in caricamento):
  TurboScan attende 20 secondi e riprova automaticamente.
- Il rilevamento AI è probabilistico e va inteso come indicazione, non come
  prova definitiva.

## 🧪 Test

La logica pura di rilevamento è isolata in [`detector.js`](detector.js) e
testata con il runner integrato di Node (`node:test` + `node:assert`),
l'equivalente JavaScript di JUnit.

```bash
npm test               # tutta la suite
npm run test:unit      # solo test unitari (no rete)
npm run test:integration  # solo integrazione (richiede Tests/token.txt)
```

- **Test unitari** ([`Tests/detector.unit.test.js`](Tests/detector.unit.test.js))
  — deterministici, senza rete: parsing della risposta del modello, costruzione
  del payload, troncamento, mappatura punteggio→colore.
- **Test di integrazione** ([`Tests/api.integration.test.js`](Tests/api.integration.test.js))
  — chiamano davvero l'API HF. Includono il **test di regressione** del bug
  *"Errore API (400)"* (gli input lunghi ora vengono troncati lato server) e un
  test **end-to-end** sul sito di esempio
  [`Tests/webSiteSample.html`](Tests/webSiteSample.html).

Il token va messo in `Tests/token.txt` (vedi `Tests/token.txt.example`): è
**ignorato da git** e non finisce mai su GitHub. Se assente, i test di
integrazione vengono saltati automaticamente (utile in CI).

## 🛠️ Gestione errori

Ogni chiamata API gestisce: token non valido (401/403), rate limit (429),
modello in caricamento (503, con retry automatico) ed errori di rete.

---

Progetto realizzato come dimostrazione tecnica — vanilla JS, Manifest V3,
integrazione con API di inference gratuite.
