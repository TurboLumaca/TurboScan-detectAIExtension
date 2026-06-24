// content.js — script iniettato in ogni pagina.
// Responsabile di: individuare i paragrafi, inviarli al background per
// l'analisi, colorarli con la heatmap, mostrare la legenda e l'overlay
// del testo selezionato tramite menu contestuale.

// Stato dell'analisi corrente, interrogabile dal popup.
const statoTurboscan = {
  inCorso: false,
  completati: 0,
  totale: 0,
  punteggioMedio: 0,
  attiva: false,
};

// Riferimenti agli elementi analizzati, per poterli ripulire al reset.
let elementiAnalizzati = [];

// Dimensione del batch di paragrafi inviati insieme al background.
const dimensioneBatch = 3;

// ---------------------------------------------------------------------------
// Router dei messaggi da popup.js e background.js.
// ---------------------------------------------------------------------------
chrome.runtime.onMessage.addListener((messaggio, sender, sendResponse) => {
  if (messaggio.type === "turboscanStart") {
    avviaAnalisi();
    sendResponse({ ok: true });
    return;
  }

  if (messaggio.type === "turboscanReset") {
    resetAnalisi();
    sendResponse({ ok: true });
    return;
  }

  if (messaggio.type === "turboscanGetStatus") {
    sendResponse({ stato: statoTurboscan });
    return;
  }

  // Risultato dell'analisi del testo selezionato (menu contestuale).
  if (messaggio.type === "turboscanSelectionResult") {
    mostraOverlaySelezione(messaggio.score, null);
    return;
  }

  if (messaggio.type === "turboscanSelectionError") {
    mostraOverlaySelezione(null, messaggio.messaggio);
    return;
  }
});

// ---------------------------------------------------------------------------
// Avvia l'analisi dell'intera pagina.
// ---------------------------------------------------------------------------
async function avviaAnalisi() {
  // Evita doppie esecuzioni simultanee.
  if (statoTurboscan.inCorso) return;

  const paragrafi = trovaParagrafi();

  statoTurboscan.inCorso = true;
  statoTurboscan.attiva = true;
  statoTurboscan.completati = 0;
  statoTurboscan.totale = paragrafi.length;
  statoTurboscan.punteggioMedio = 0;
  elementiAnalizzati = [];

  creaLegenda();
  inviaProgresso();

  if (paragrafi.length === 0) {
    statoTurboscan.inCorso = false;
    inviaProgresso();
    return;
  }

  let sommaPunteggi = 0;

  // Elabora i paragrafi in batch da "dimensioneBatch".
  for (let i = 0; i < paragrafi.length; i += dimensioneBatch) {
    const lotto = paragrafi.slice(i, i + dimensioneBatch);
    const testi = lotto.map((el) => estraiTesto(el));

    let risposta;
    try {
      risposta = await chrome.runtime.sendMessage({
        type: "analyzeBatch",
        testi,
      });
    } catch (errore) {
      // Il service worker potrebbe essere stato sospeso: interrompe l'analisi.
      break;
    }

    if (!risposta || !risposta.ok) {
      // Errore (token, rate limit, ecc.): mostra in legenda e interrompe.
      aggiornaLegendaErrore(risposta ? risposta.errore : "Errore sconosciuto.");
      break;
    }

    // Colora ogni paragrafo del lotto con il punteggio ottenuto.
    risposta.risultati.forEach((punteggio, indice) => {
      const elemento = lotto[indice];
      coloraParagrafo(elemento, punteggio);
      elementiAnalizzati.push(elemento);
      sommaPunteggi += punteggio;
      statoTurboscan.completati += 1;
    });

    statoTurboscan.punteggioMedio = sommaPunteggi / statoTurboscan.completati;
    aggiornaLegenda();
    inviaProgresso();
  }

  statoTurboscan.inCorso = false;
  inviaProgresso();
}

// ---------------------------------------------------------------------------
// Individua i paragrafi candidati: <p>, <article> e <div> con testo > 100 char,
// escludendo elementi invisibili e zone di navigazione.
// ---------------------------------------------------------------------------
function trovaParagrafi() {
  const candidati = document.querySelectorAll("p, article, div");
  const risultato = [];

  candidati.forEach((el) => {
    if (!elementoIdoneo(el)) return;
    risultato.push(el);
  });

  return risultato;
}

// ---------------------------------------------------------------------------
// Valuta se un elemento è un paragrafo di contenuto analizzabile.
// ---------------------------------------------------------------------------
function elementoIdoneo(el) {
  // Esclude le zone di navigazione e di struttura.
  if (el.closest("nav, header, footer, aside, button, form")) return false;

  // Per i <div>, considera solo quelli "foglia" (senza altri div/p figli),
  // per evitare di colorare grossi contenitori.
  if (el.tagName === "DIV") {
    if (el.querySelector("p, div, article")) return false;
  }

  // Usa solo il testo diretto, non quello dei figli annidati profondi.
  const testo = estraiTesto(el);
  if (testo.length <= 100) return false;

  // Filtra gli elementi invisibili.
  const stile = window.getComputedStyle(el);
  if (stile.display === "none" || stile.visibility === "hidden" || stile.opacity === "0") {
    return false;
  }
  const rettangolo = el.getBoundingClientRect();
  if (rettangolo.width === 0 && rettangolo.height === 0) return false;

  return true;
}

// ---------------------------------------------------------------------------
// Estrae e normalizza il testo di un elemento.
// ---------------------------------------------------------------------------
function estraiTesto(el) {
  return (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim();
}

// ---------------------------------------------------------------------------
// Colora un paragrafo con una sfumatura bianco (umano) → rosso (AI),
// opacità contenuta per non disturbare la lettura. Aggiunge il tooltip.
// ---------------------------------------------------------------------------
function coloraParagrafo(el, punteggio) {
  const percentuale = Math.round(punteggio * 100);

  // Interpolazione bianco→rosso: più alto il punteggio AI, più intenso il rosso.
  const verdeBlu = Math.round(255 * (1 - punteggio));
  el.style.backgroundColor = `rgba(255, ${verdeBlu}, ${verdeBlu}, 0.3)`;
  el.style.transition = "background-color 0.4s ease";
  el.style.borderRadius = "4px";

  // Tooltip nativo con la percentuale esatta.
  el.setAttribute("title", `${percentuale}% probabilità AI`);
  el.dataset.turboscan = "1";
}

// ---------------------------------------------------------------------------
// Rimuove tutti i colori, i tooltip e la legenda inseriti dall'analisi.
// ---------------------------------------------------------------------------
function resetAnalisi() {
  elementiAnalizzati.forEach((el) => {
    el.style.backgroundColor = "";
    el.style.borderRadius = "";
    el.removeAttribute("title");
    delete el.dataset.turboscan;
  });
  elementiAnalizzati = [];

  statoTurboscan.attiva = false;
  statoTurboscan.inCorso = false;
  statoTurboscan.completati = 0;
  statoTurboscan.totale = 0;
  statoTurboscan.punteggioMedio = 0;

  const legenda = document.getElementById("turboscanLegend");
  if (legenda) legenda.remove();

  inviaProgresso();
}

// ---------------------------------------------------------------------------
// Comunica al popup lo stato di avanzamento corrente.
// ---------------------------------------------------------------------------
function inviaProgresso() {
  chrome.runtime
    .sendMessage({ type: "turboscanProgress", stato: statoTurboscan })
    .catch(() => {
      // Il popup potrebbe essere chiuso: ignora l'errore.
    });
}

// ---------------------------------------------------------------------------
// Crea l'overlay fisso in basso a destra con legenda e score medio.
// ---------------------------------------------------------------------------
function creaLegenda() {
  let legenda = document.getElementById("turboscanLegend");
  if (legenda) return;

  legenda = document.createElement("div");
  legenda.id = "turboscanLegend";
  legenda.style.cssText = `
    position: fixed; bottom: 20px; right: 20px; z-index: 2147483647;
    background: #1a1a2e; color: #fff; padding: 14px 16px; border-radius: 12px;
    font-family: -apple-system, Segoe UI, Roboto, sans-serif; font-size: 13px;
    box-shadow: 0 8px 28px rgba(0,0,0,0.45); width: 220px;
    border: 1px solid rgba(255,255,255,0.08);
  `;
  legenda.innerHTML = `
    <div style="font-weight:700;margin-bottom:8px;display:flex;align-items:center;gap:6px;">
      <span style="color:#ff6b35;">⚡ TurboScan</span>
    </div>
    <div id="turboscanLegendScore" style="font-size:12px;margin-bottom:8px;color:#bbb;">
      Analisi in corso…
    </div>
    <div style="height:10px;border-radius:5px;background:linear-gradient(90deg,#ffffff,#ff3b3b);margin-bottom:4px;"></div>
    <div style="display:flex;justify-content:space-between;font-size:11px;color:#999;">
      <span>Umano</span><span>AI</span>
    </div>
  `;
  document.body.appendChild(legenda);
}

// ---------------------------------------------------------------------------
// Aggiorna lo score medio mostrato nella legenda.
// ---------------------------------------------------------------------------
function aggiornaLegenda() {
  const riga = document.getElementById("turboscanLegendScore");
  if (!riga) return;
  const percentuale = Math.round(statoTurboscan.punteggioMedio * 100);
  riga.textContent = `Score medio pagina: ${percentuale}% AI (${statoTurboscan.completati}/${statoTurboscan.totale})`;
  riga.style.color = "#bbb";
}

// ---------------------------------------------------------------------------
// Mostra un messaggio di errore nella legenda.
// ---------------------------------------------------------------------------
function aggiornaLegendaErrore(messaggio) {
  const riga = document.getElementById("turboscanLegendScore");
  if (!riga) return;
  riga.textContent = `⚠️ ${messaggio}`;
  riga.style.color = "#ff6b6b";
}

// ---------------------------------------------------------------------------
// Overlay del risultato per il testo selezionato (menu contestuale).
// Compare vicino alla selezione e si chiude cliccando fuori.
// ---------------------------------------------------------------------------
function mostraOverlaySelezione(punteggio, messaggioErrore) {
  // Rimuove un eventuale overlay precedente.
  const vecchio = document.getElementById("turboscanSelectionOverlay");
  if (vecchio) vecchio.remove();

  // Calcola la posizione vicino alla selezione corrente.
  const selezione = window.getSelection();
  let top = window.scrollY + 80;
  let left = window.scrollX + 80;
  if (selezione && selezione.rangeCount > 0) {
    const rettangolo = selezione.getRangeAt(0).getBoundingClientRect();
    if (rettangolo.width || rettangolo.height) {
      top = window.scrollY + rettangolo.bottom + 8;
      left = window.scrollX + rettangolo.left;
    }
  }

  const overlay = document.createElement("div");
  overlay.id = "turboscanSelectionOverlay";
  overlay.style.cssText = `
    position: absolute; top: ${top}px; left: ${left}px; z-index: 2147483647;
    background: #1a1a2e; color: #fff; padding: 14px 16px; border-radius: 12px;
    font-family: -apple-system, Segoe UI, Roboto, sans-serif; font-size: 13px;
    box-shadow: 0 8px 28px rgba(0,0,0,0.5); max-width: 260px;
    border: 1px solid rgba(255,255,255,0.1);
  `;

  if (messaggioErrore) {
    overlay.innerHTML = `
      <div style="font-weight:700;color:#ff6b35;margin-bottom:6px;">⚡ TurboScan</div>
      <div style="color:#ff6b6b;">⚠️ ${messaggioErrore}</div>
    `;
  } else {
    const percentuale = Math.round(punteggio * 100);
    const verdeBlu = Math.round(255 * (1 - punteggio));
    const colore = `rgb(255, ${verdeBlu}, ${verdeBlu})`;
    const verdetto = percentuale >= 50 ? "Probabilmente AI" : "Probabilmente umano";
    overlay.innerHTML = `
      <div style="font-weight:700;color:#ff6b35;margin-bottom:8px;">⚡ TurboScan</div>
      <div style="font-size:26px;font-weight:800;color:${colore};">${percentuale}%</div>
      <div style="color:#bbb;margin-top:2px;">probabilità AI · ${verdetto}</div>
    `;
  }

  document.body.appendChild(overlay);

  // Chiusura cliccando al di fuori dell'overlay.
  setTimeout(() => {
    function chiudi(evento) {
      if (!overlay.contains(evento.target)) {
        overlay.remove();
        document.removeEventListener("mousedown", chiudi);
      }
    }
    document.addEventListener("mousedown", chiudi);
  }, 0);
}
