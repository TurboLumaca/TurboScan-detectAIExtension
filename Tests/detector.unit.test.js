// detector.unit.test.js — test unitari della logica pura di TurboScan.
// Equivalente di una classe di test JUnit: niente rete, niente browser,
// solo asserzioni deterministiche sulle funzioni di detector.js.
//
// Esecuzione:  npm run test:unit   (oppure: node --test Tests/detector.unit.test.js)

import { test } from "node:test";
import assert from "node:assert/strict";

import {
  costruisciPayload,
  estraiPunteggioAi,
  coloreDaPunteggio,
  maxCaratteriInput,
  etichettaAi,
  etichettaUmano,
} from "../detector.js";

// ===========================================================================
// costruisciPayload
// ===========================================================================
test("costruisciPayload include candidate_labels per il modello zero-shot", () => {
  const payload = costruisciPayload("testo qualsiasi");
  assert.ok(Array.isArray(payload.parameters.candidate_labels), "candidate_labels mancante");
  assert.equal(payload.parameters.candidate_labels.length, 2);
  assert.equal(payload.parameters.candidate_labels[0], etichettaAi);
  assert.equal(payload.parameters.candidate_labels[1], etichettaUmano);
});

test("costruisciPayload include truncation:true per evitare il 400 su input lunghi", () => {
  const payload = costruisciPayload("testo qualsiasi");
  assert.equal(payload.parameters.truncation, true);
});

test("costruisciPayload tronca gli input oltre il limite di caratteri", () => {
  const testoLungo = "a".repeat(maxCaratteriInput + 500);
  const payload = costruisciPayload(testoLungo);
  assert.equal(payload.inputs.length, maxCaratteriInput);
});

test("costruisciPayload non rompe su input vuoto o nullo", () => {
  assert.equal(costruisciPayload("").inputs, "");
  assert.equal(costruisciPayload(null).inputs, "");
  assert.equal(costruisciPayload(undefined).inputs, "");
});

// ===========================================================================
// estraiPunteggioAi — formato risposta zero-shot mDeBERTa
// ===========================================================================
test("estraiPunteggioAi legge il punteggio AI dalla risposta zero-shot reale", () => {
  // Formato effettivo restituito da mDeBERTa: array piatto di {label, score}.
  const risposta = [
    { label: "testo generato da intelligenza artificiale", score: 0.9007874727249146 },
    { label: "testo scritto da un essere umano", score: 0.09921251237392426 },
  ];
  const punteggio = estraiPunteggioAi(risposta);
  assert.ok(Math.abs(punteggio - 0.9007874727249146) < 1e-9);
});

test("estraiPunteggioAi gestisce il caso in cui il testo umano risulta primo nell'ordine", () => {
  // Il modello ordina per score decrescente: se vince il testo umano,
  // l'etichetta AI è al secondo posto con score basso.
  const risposta = [
    { label: "testo scritto da un essere umano", score: 0.524 },
    { label: "testo generato da intelligenza artificiale", score: 0.476 },
  ];
  const punteggio = estraiPunteggioAi(risposta);
  assert.ok(Math.abs(punteggio - 0.476) < 1e-9);
});

test("estraiPunteggioAi ricava punteggio AI da etichetta umano se quella AI manca", () => {
  // Fallback: se c'è solo l'etichetta "umano", punteggio AI = 1 - score_umano.
  const risposta = [{ label: "testo scritto da un essere umano", score: 0.7 }];
  const punteggio = estraiPunteggioAi(risposta);
  assert.ok(Math.abs(punteggio - 0.3) < 1e-9);
});

test("estraiPunteggioAi lancia errore su risposta vuota o non valida", () => {
  assert.throws(() => estraiPunteggioAi([]), /non valida/);
  assert.throws(() => estraiPunteggioAi(null), /non valida/);
  assert.throws(() => estraiPunteggioAi("xyz"), /non valida/);
});

test("estraiPunteggioAi lancia errore se le etichette sono irriconoscibili", () => {
  const risposta = [{ label: "sport", score: 0.8 }, { label: "tecnologia", score: 0.2 }];
  assert.throws(() => estraiPunteggioAi(risposta), /non trovata/);
});

// ===========================================================================
// coloreDaPunteggio
// ===========================================================================
test("coloreDaPunteggio: 0 (umano) è bianco, 1 (AI) è rosso pieno", () => {
  assert.equal(coloreDaPunteggio(0), "rgba(255, 255, 255, 0.3)");
  assert.equal(coloreDaPunteggio(1), "rgba(255, 0, 0, 0.3)");
});

test("coloreDaPunteggio limita i valori fuori range [0,1]", () => {
  assert.equal(coloreDaPunteggio(-5), "rgba(255, 255, 255, 0.3)");
  assert.equal(coloreDaPunteggio(99), "rgba(255, 0, 0, 0.3)");
});

test("coloreDaPunteggio produce un rosso intermedio per 0.5", () => {
  const colore = coloreDaPunteggio(0.5);
  assert.equal(colore, "rgba(255, 128, 128, 0.3)");
});
