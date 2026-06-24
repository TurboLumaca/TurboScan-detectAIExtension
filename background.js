// background.js — service worker di TurboScan
// Gestisce: onboarding al primo avvio, menu contestuale tasto destro,
// e tutte le chiamate alla Hugging Face Inference API.

// La logica pura (URL, payload, parsing) vive in detector.js, condivisa con
// la suite di test. Per usare import il service worker è "type": "module".
import { modelUrl, costruisciPayload, estraiPunteggioAi } from "./detector.js";

// Endpoint del modello di rilevamento AI su Hugging Face.
const apiUrl = modelUrl;

// Tempo di attesa (ms) prima di riprovare quando il modello sta caricando (503).
const modelLoadingRetryDelay = 20000;

// ---------------------------------------------------------------------------
// Primo avvio: apre l'onboarding e crea la voce del menu contestuale.
// ---------------------------------------------------------------------------
chrome.runtime.onInstalled.addListener((details) => {
  // Apre l'onboarding solo alla prima installazione, non agli aggiornamenti.
  if (details.reason === "install") {
    chrome.tabs.create({ url: chrome.runtime.getURL("onboarding.html") });
  }

  // Crea la voce "Ispeziona con TurboScan" sul testo selezionato.
  chrome.contextMenus.create({
    id: "turboscanInspect",
    title: "🔍 Ispeziona con TurboScan",
    contexts: ["selection"],
  });
});

// ---------------------------------------------------------------------------
// Click sul menu contestuale: analizza il testo selezionato e invia il
// risultato al content script, che lo mostra in un overlay vicino alla selezione.
// ---------------------------------------------------------------------------
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== "turboscanInspect" || !info.selectionText) return;

  const testo = info.selectionText.trim();

  try {
    const punteggio = await analizzaTesto(testo);
    chrome.tabs.sendMessage(tab.id, {
      type: "turboscanSelectionResult",
      score: punteggio,
      testo,
    });
  } catch (errore) {
    chrome.tabs.sendMessage(tab.id, {
      type: "turboscanSelectionError",
      messaggio: errore.message,
    });
  }
});

// ---------------------------------------------------------------------------
// Router dei messaggi provenienti da content.js e popup.js.
// ---------------------------------------------------------------------------
chrome.runtime.onMessage.addListener((messaggio, sender, sendResponse) => {
  // Analisi di un batch di paragrafi (richiesto dal content script).
  if (messaggio.type === "analyzeBatch") {
    analizzaBatch(messaggio.testi)
      .then((risultati) => sendResponse({ ok: true, risultati }))
      .catch((errore) => sendResponse({ ok: false, errore: errore.message }));
    return true; // Risposta asincrona.
  }

  // Verifica della validità del token (usato dall'onboarding).
  if (messaggio.type === "validateToken") {
    validaToken(messaggio.token)
      .then((valido) => sendResponse({ ok: true, valido }))
      .catch((errore) => sendResponse({ ok: false, errore: errore.message }));
    return true;
  }
});

// ---------------------------------------------------------------------------
// Recupera il token Hugging Face salvato in chrome.storage.local.
// ---------------------------------------------------------------------------
async function recuperaToken() {
  const dati = await chrome.storage.local.get("hfToken");
  const token = dati.hfToken;
  if (!token) {
    throw new Error("Token Hugging Face non configurato. Completa l'onboarding.");
  }
  return token;
}

// ---------------------------------------------------------------------------
// Analizza una lista di testi in sequenza e restituisce i relativi punteggi.
// ---------------------------------------------------------------------------
async function analizzaBatch(testi) {
  const risultati = [];
  for (const testo of testi) {
    const punteggio = await analizzaTesto(testo);
    risultati.push(punteggio);
  }
  return risultati;
}

// ---------------------------------------------------------------------------
// Chiama l'API Hugging Face per un singolo testo e restituisce la probabilità
// (0..1) che sia generato da AI. Gestisce 503 con retry automatico.
// ---------------------------------------------------------------------------
async function analizzaTesto(testo, tentativo = 0) {
  const token = await recuperaToken();

  let risposta;
  try {
    risposta = await fetch(apiUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      // costruisciPayload include truncation:true per troncare lato server al
      // limite del modello (512 token) ed evitare l'errore 400 sugli input lunghi.
      body: JSON.stringify(costruisciPayload(testo)),
    });
  } catch (erroreRete) {
    throw new Error("Errore di rete durante la chiamata all'API.");
  }

  // 503: il modello è in fase di caricamento. Attende e riprova una volta.
  if (risposta.status === 503) {
    if (tentativo === 0) {
      await attendi(modelLoadingRetryDelay);
      return analizzaTesto(testo, tentativo + 1);
    }
    throw new Error("Il modello AI è in caricamento. Riprova tra poco.");
  }

  // 401/403: token non valido o senza permessi sull'inference.
  if (risposta.status === 401 || risposta.status === 403) {
    throw new Error("Token non valido o senza permessi di inference.");
  }

  // 429: limite di richieste superato.
  if (risposta.status === 429) {
    throw new Error("Limite di richieste raggiunto. Attendi qualche minuto.");
  }

  if (!risposta.ok) {
    throw new Error(`Errore API (${risposta.status}).`);
  }

  const dati = await risposta.json();
  return estraiPunteggioAi(dati);
}

// ---------------------------------------------------------------------------
// Verifica la validità di un token tentando una piccola chiamata di inference.
// ---------------------------------------------------------------------------
async function validaToken(token) {
  let risposta;
  try {
    risposta = await fetch(apiUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ inputs: "TurboScan token test." }),
    });
  } catch (erroreRete) {
    throw new Error(
      "Impossibile raggiungere Hugging Face. Controlla la connessione e riprova."
    );
  }

  // 401/403 indicano un token non valido o senza permessi.
  if (risposta.status === 401 || risposta.status === 403) {
    return false;
  }

  // 503 (modello in caricamento) e 200 indicano che il token è accettato.
  return true;
}

// ---------------------------------------------------------------------------
// Piccola utility: promessa che si risolve dopo i millisecondi indicati.
// ---------------------------------------------------------------------------
function attendi(ms) {
  return new Promise((risolvi) => setTimeout(risolvi, ms));
}
