// api.integration.test.js — test di integrazione che chiamano realmente
// l'API Hugging Face usando il token in Tests/token.txt.
//
// Modello: MoritzLaurer/mDeBERTa-v3-base-mnli-xnli (zero-shot multilingua).
// Scelto perché è l'unico modello gratuito su HF che funziona anche su testo
// italiano. I modelli RoBERTa-based sono addestrati solo su inglese e
// classificano il testo italiano sempre come "umano" — verificato con test.
//
// Se Tests/token.txt non esiste, i test vengono saltati automaticamente
// (utile in CI/GitHub dove il token non è presente).
//
// Esecuzione:  npm run test:integration

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import { modelUrl, costruisciPayload, estraiPunteggioAi } from "../detector.js";

const cartella = dirname(fileURLToPath(import.meta.url));
const percorsoToken = join(cartella, "token.txt");
const percorsoSito = join(cartella, "webSiteSample.html");

const token = existsSync(percorsoToken)
  ? readFileSync(percorsoToken, "utf8").trim()
  : null;
const saltaSeNoToken = { skip: token ? false : "token.txt assente: test saltato" };

// Testo chiaramente generato da AI (stile formale, strutturato, privo di voce).
const TESTO_AI_IT =
  "L'intelligenza artificiale rappresenta una delle rivoluzioni tecnologiche più significative del nostro tempo. " +
  "Grazie ai progressi nel machine learning e nelle reti neurali, oggi è possibile automatizzare processi complessi " +
  "e ottenere risultati straordinari in ambiti che spaziano dalla medicina alla creatività artistica.";

// Testo chiaramente umano (colloquiale, irregolare, con errori tipici).
const TESTO_UMANO_IT =
  "ieri sera stavo guardando la partita e ho visto che l'arbitro ha fischiato un fallo assurdo nel secondo tempo, " +
  "tipo letteralmente nessuno capisce cosa stesse pensando, mio fratello si è alzato dal divano urlando";

// ---------------------------------------------------------------------------
// Helper: chiama l'API con payload zero-shot e gestisce il 503 con retry.
// ---------------------------------------------------------------------------
async function chiamaApi(testo, tentativo = 0) {
  const risposta = await fetch(modelUrl, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(costruisciPayload(testo)),
  });

  if (risposta.status === 503 && tentativo === 0) {
    await new Promise((r) => setTimeout(r, 20000));
    return chiamaApi(testo, tentativo + 1);
  }

  const corpo = await risposta.json();
  return { status: risposta.status, corpo };
}

// ---------------------------------------------------------------------------
// Estrae i paragrafi analizzabili (>100 caratteri) da un HTML grezzo.
// ---------------------------------------------------------------------------
function estraiParagrafi(html) {
  const paragrafi = [];
  const regex = /<p[^>]*>([\s\S]*?)<\/p>/gi;
  let trovato;
  while ((trovato = regex.exec(html)) !== null) {
    const testo = trovato[1].replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
    if (testo.length > 100) paragrafi.push(testo);
  }
  return paragrafi;
}

// ===========================================================================
// 1) TEST DI REGRESSIONE — il bug "Errore API (400)" su input lunghi.
// ===========================================================================
test(
  "REGRESSIONE: un input lungo NON deve più dare 400 (truncation lato server)",
  { ...saltaSeNoToken, timeout: 60000 },
  async () => {
    const testoLungo =
      "L'intelligenza artificiale ha trasformato profondamente la società moderna. ".repeat(50);
    const { status, corpo } = await chiamaApi(testoLungo);
    assert.equal(status, 200, `atteso 200, ottenuto ${status}: ${JSON.stringify(corpo)}`);
    const punteggio = estraiPunteggioAi(corpo);
    assert.ok(punteggio >= 0 && punteggio <= 1, "punteggio fuori dal range [0,1]");
  }
);

// ===========================================================================
// 2) Testo AI in ITALIANO → deve essere classificato come AI (> 50%).
//    Verifica il motivo principale per cui abbiamo cambiato modello:
//    il vecchio chatgpt-detector-roberta dava 0.03% su testo italiano.
// ===========================================================================
test(
  "testo AI in italiano deve essere classificato come AI (>50%)",
  { ...saltaSeNoToken, timeout: 60000 },
  async () => {
    const { status, corpo } = await chiamaApi(TESTO_AI_IT);
    assert.equal(status, 200);
    const punteggio = estraiPunteggioAi(corpo);
    console.log(`   → Testo AI IT: ${(punteggio * 100).toFixed(1)}% AI`);
    assert.ok(
      punteggio > 0.5,
      `atteso >50% AI, ottenuto ${(punteggio * 100).toFixed(1)}%. ` +
        "Il modello non rileva AI in italiano — considera di cambiare modello."
    );
  }
);

// ===========================================================================
// 3) Testo umano colloquiale → deve essere classificato come umano (< 60% AI).
//    Soglia permissiva perché i modelli zero-shot hanno falsi positivi.
// ===========================================================================
test(
  "testo umano colloquiale deve avere un basso punteggio AI (<60%)",
  { ...saltaSeNoToken, timeout: 60000 },
  async () => {
    const { status, corpo } = await chiamaApi(TESTO_UMANO_IT);
    assert.equal(status, 200);
    const punteggio = estraiPunteggioAi(corpo);
    console.log(`   → Testo Umano IT: ${(punteggio * 100).toFixed(1)}% AI`);
    assert.ok(
      punteggio < 0.6,
      `falso positivo troppo alto: ${(punteggio * 100).toFixed(1)}% AI su testo umano`
    );
  }
);

// ===========================================================================
// 4) END-TO-END sul sito di esempio generato da AI.
//    Analizza tutti i paragrafi >100 char e verifica che la pipeline funzioni
//    (status 200, punteggio valido per ogni paragrafo, score medio calcolato).
// ===========================================================================
test(
  "END-TO-END: analizza il sito AI di esempio e produce uno score medio valido",
  { ...saltaSeNoToken, timeout: 120000 },
  async () => {
    const html = readFileSync(percorsoSito, "utf8");
    const paragrafi = estraiParagrafi(html);

    assert.ok(paragrafi.length > 0, "nessun paragrafo >100 char trovato nel sito di esempio");

    let somma = 0;
    for (const paragrafo of paragrafi) {
      const { status, corpo } = await chiamaApi(paragrafo);
      assert.equal(status, 200, `paragrafo fallito (${status})`);
      const punteggio = estraiPunteggioAi(corpo);
      assert.ok(punteggio >= 0 && punteggio <= 1, "punteggio non valido");
      somma += punteggio;
    }

    const scoreMedio = somma / paragrafi.length;
    console.log(
      `   → Paragrafi analizzati: ${paragrafi.length} · Score medio AI: ${(
        scoreMedio * 100
      ).toFixed(1)}%`
    );
    assert.ok(scoreMedio >= 0 && scoreMedio <= 1, "score medio fuori range");
  }
);
