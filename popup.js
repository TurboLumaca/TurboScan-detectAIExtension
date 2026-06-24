// popup.js — logica del popup di TurboScan.
// Gestisce il controllo del token, il toggle di analisi, la barra di
// progresso e il pulsante di reset, comunicando con il content script.

// Riferimenti agli elementi del DOM.
const vistaOnboarding = document.getElementById("vistaOnboarding");
const vistaPrincipale = document.getElementById("vistaPrincipale");
const apriOnboarding = document.getElementById("apriOnboarding");
const toggleAnalisi = document.getElementById("toggleAnalisi");
const btnReset = document.getElementById("btnReset");
const scoreValore = document.getElementById("scoreValore");
const statoValore = document.getElementById("statoValore");
const progressFill = document.getElementById("progressFill");
const progressTesto = document.getElementById("progressTesto");

// ---------------------------------------------------------------------------
// Inizializzazione: verifica la presenza del token e mostra la vista corretta.
// ---------------------------------------------------------------------------
document.addEventListener("DOMContentLoaded", inizializza);

async function inizializza() {
  const dati = await chrome.storage.local.get("hfToken");

  if (!dati.hfToken) {
    // Token mancante: rimanda all'onboarding.
    vistaOnboarding.classList.remove("hidden");
    return;
  }

  vistaPrincipale.classList.remove("hidden");

  // Recupera lo stato corrente dell'analisi dal content script.
  const tab = await tabAttiva();
  if (tab) {
    chrome.tabs.sendMessage(tab.id, { type: "turboscanGetStatus" }, (risposta) => {
      // Ignora l'errore se il content script non è presente (es. pagina chrome://).
      if (chrome.runtime.lastError) return;
      if (risposta && risposta.stato) {
        aggiornaUI(risposta.stato);
        toggleAnalisi.checked = risposta.stato.attiva;
      }
    });
  }
}

// ---------------------------------------------------------------------------
// Apertura dell'onboarding.
// ---------------------------------------------------------------------------
apriOnboarding.addEventListener("click", () => {
  chrome.tabs.create({ url: chrome.runtime.getURL("onboarding.html") });
});

// ---------------------------------------------------------------------------
// Toggle ON/OFF dell'analisi della pagina.
// ---------------------------------------------------------------------------
toggleAnalisi.addEventListener("change", async () => {
  const tab = await tabAttiva();
  if (!tab) return;

  if (toggleAnalisi.checked) {
    statoValore.textContent = "Analisi in corso…";
    chrome.tabs.sendMessage(tab.id, { type: "turboscanStart" }, () => {
      if (chrome.runtime.lastError) {
        statoValore.textContent = "Pagina non supportata";
        toggleAnalisi.checked = false;
      }
    });
  } else {
    chrome.tabs.sendMessage(tab.id, { type: "turboscanReset" }, () => {
      if (chrome.runtime.lastError) return;
    });
    resetUI();
  }
});

// ---------------------------------------------------------------------------
// Pulsante di reset: rimuove i colori e azzera la UI.
// ---------------------------------------------------------------------------
btnReset.addEventListener("click", async () => {
  const tab = await tabAttiva();
  if (!tab) return;
  chrome.tabs.sendMessage(tab.id, { type: "turboscanReset" }, () => {
    if (chrome.runtime.lastError) return;
  });
  toggleAnalisi.checked = false;
  resetUI();
});

// ---------------------------------------------------------------------------
// Ricezione degli aggiornamenti di progresso dal content script.
// ---------------------------------------------------------------------------
chrome.runtime.onMessage.addListener((messaggio) => {
  if (messaggio.type === "turboscanProgress" && messaggio.stato) {
    aggiornaUI(messaggio.stato);
  }
});

// ---------------------------------------------------------------------------
// Aggiorna la UI in base allo stato dell'analisi.
// ---------------------------------------------------------------------------
function aggiornaUI(stato) {
  const percentuale = Math.round(stato.punteggioMedio * 100);
  scoreValore.textContent = stato.completati > 0 ? `${percentuale}%` : "—";

  // Indicatore di stato testuale.
  if (stato.inCorso) {
    statoValore.textContent = "Analisi in corso…";
  } else if (stato.completati > 0) {
    statoValore.textContent = "Completato";
  } else {
    statoValore.textContent = "In attesa";
  }

  // Barra di progresso.
  const avanzamento = stato.totale > 0 ? (stato.completati / stato.totale) * 100 : 0;
  progressFill.style.width = `${avanzamento}%`;
  progressTesto.textContent = `${stato.completati} / ${stato.totale} paragrafi`;
}

// ---------------------------------------------------------------------------
// Riporta la UI allo stato iniziale.
// ---------------------------------------------------------------------------
function resetUI() {
  scoreValore.textContent = "—";
  statoValore.textContent = "In attesa";
  progressFill.style.width = "0%";
  progressTesto.textContent = "0 / 0 paragrafi";
}

// ---------------------------------------------------------------------------
// Utility: restituisce la scheda attiva corrente.
// ---------------------------------------------------------------------------
async function tabAttiva() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}
