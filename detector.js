// detector.js — logica "pura" di rilevamento AI, condivisa tra il service
// worker (background.js) e la suite di test Node. Non usa API del browser,
// così può essere testata in isolamento (come una classe di business logic
// testata con JUnit in Java).

// URL del modello. Usiamo mDeBERTa in modalità zero-shot perché è l'unico
// modello gratuito su HF che funziona su testo italiano (e in 100+ lingue).
// I modelli RoBERTa-based (chatgpt-detector-roberta, openai-detector) sono
// addestrati solo su inglese e classificano il testo italiano sempre come
// "Human" — inutilizzabili per le nostre pagine.
export const modelUrl =
  "https://router.huggingface.co/hf-inference/models/MoritzLaurer/mDeBERTa-v3-base-mnli-xnli";

// Etichette per la classificazione zero-shot. Il modello confronta il testo
// con queste due ipotesi in linguaggio naturale e sceglie la più probabile.
export const etichettaAi = "testo generato da intelligenza artificiale";
export const etichettaUmano = "testo scritto da un essere umano";

// Numero massimo di caratteri inviati al modello (pre-troncamento prudente).
export const maxCaratteriInput = 2000;

// ---------------------------------------------------------------------------
// Costruisce il corpo della richiesta per l'API zero-shot.
// Il formato è diverso dai modelli di classificazione standard:
// usa "candidate_labels" invece di un singolo output categorico.
// ---------------------------------------------------------------------------
export function costruisciPayload(testo) {
  const input = (testo || "").slice(0, maxCaratteriInput);
  return {
    inputs: input,
    parameters: {
      candidate_labels: [etichettaAi, etichettaUmano],
      truncation: true,
    },
  };
}

// ---------------------------------------------------------------------------
// Estrae la probabilità (0..1) che il testo sia generato da AI dalla risposta
// del modello zero-shot mDeBERTa.
//
// Il formato di risposta è un array piatto di oggetti {label, score}:
//   [{"label": "testo generato da intelligenza artificiale", "score": 0.9},
//    {"label": "testo scritto da un essere umano",           "score": 0.1}]
// ---------------------------------------------------------------------------
export function estraiPunteggioAi(dati) {
  // Normalizza l'eventuale doppio annidamento restituito da altri endpoint.
  let etichette = dati;
  if (Array.isArray(etichette) && Array.isArray(etichette[0])) {
    etichette = etichette[0];
  }

  if (!Array.isArray(etichette) || etichette.length === 0) {
    throw new Error("Risposta del modello non valida.");
  }

  const voceAi = etichette.find((e) => {
    const label = (e.label || "").toLowerCase();
    return (
      label.includes("intelligenza artificiale") ||
      label.includes("artificial") ||
      label.includes("ai") ||
      label.includes("generated")
    );
  });

  if (voceAi) return voceAi.score;

  // Ricava il punteggio AI dalla voce umana se quella AI non è presente.
  const voceUmano = etichette.find((e) =>
    (e.label || "").toLowerCase().includes("umano") ||
    (e.label || "").toLowerCase().includes("human")
  );
  if (voceUmano) return 1 - voceUmano.score;

  throw new Error("Etichetta AI non trovata nella risposta del modello.");
}

// ---------------------------------------------------------------------------
// Converte un punteggio (0..1) nel colore di sfondo della heatmap:
// bianco (umano) → rosso (AI), con opacità contenuta per la leggibilità.
// ---------------------------------------------------------------------------
export function coloreDaPunteggio(punteggio) {
  const valore = Math.min(1, Math.max(0, punteggio));
  const verdeBlu = Math.round(255 * (1 - valore));
  return `rgba(255, ${verdeBlu}, ${verdeBlu}, 0.3)`;
}
