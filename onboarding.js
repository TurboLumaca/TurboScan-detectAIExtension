// onboarding.js — logica della pagina di benvenuto di TurboScan.
// Gestisce l'apertura dei link guidati, la validazione e il salvataggio
// del token Hugging Face in chrome.storage.local.

// Riferimenti agli elementi del DOM.
const apriHuggingface = document.getElementById("apriHuggingface");
const apriTokens = document.getElementById("apriTokens");
const campoToken = document.getElementById("campoToken");
const salvaToken = document.getElementById("salvaToken");
const messaggioErrore = document.getElementById("messaggioErrore");

// ---------------------------------------------------------------------------
// STEP 1 e 2: apertura dei link Hugging Face in una nuova scheda.
// ---------------------------------------------------------------------------
apriHuggingface.addEventListener("click", () => {
  window.open("https://huggingface.co/join", "_blank");
});

apriTokens.addEventListener("click", () => {
  window.open("https://huggingface.co/settings/tokens", "_blank");
});

// ---------------------------------------------------------------------------
// STEP 3: validazione e salvataggio del token.
// ---------------------------------------------------------------------------
salvaToken.addEventListener("click", async () => {
  const token = campoToken.value.trim();

  // Validazione di base: il token deve iniziare con "hf_".
  if (!token.startsWith("hf_")) {
    mostraErrore('Il token non è valido: deve iniziare con "hf_".');
    return;
  }

  // Disabilita il pulsante durante la verifica remota.
  salvaToken.disabled = true;
  salvaToken.textContent = "Verifica in corso…";
  nascondiErrore();

  try {
    // Chiede al background di verificare che il token sia accettato dall'API.
    const risposta = await chrome.runtime.sendMessage({
      type: "validateToken",
      token,
    });

    if (!risposta || !risposta.ok) {
      throw new Error(
        risposta && risposta.errore
          ? risposta.errore
          : "Impossibile verificare il token."
      );
    }

    if (!risposta.valido) {
      throw new Error(
        'Token rifiutato dall\'API. Verifica di aver spuntato "Make calls to Inference Providers".'
      );
    }

    // Token valido: lo salva e mostra il messaggio di successo.
    await chrome.storage.local.set({ hfToken: token });
    mostraSuccesso();
  } catch (errore) {
    mostraErrore(errore.message);
    salvaToken.disabled = false;
    salvaToken.textContent = "Salva e inizia";
  }
});

// ---------------------------------------------------------------------------
// Funzioni di supporto per i messaggi a schermo.
// ---------------------------------------------------------------------------
function mostraErrore(testo) {
  messaggioErrore.textContent = `⚠️ ${testo}`;
  messaggioErrore.classList.remove("hidden", "successo");
  messaggioErrore.classList.add("errore");
}

function nascondiErrore() {
  messaggioErrore.classList.add("hidden");
}

function mostraSuccesso() {
  messaggioErrore.textContent =
    "✅ Token salvato! Ora apri una pagina qualsiasi e clicca l'icona di TurboScan per iniziare.";
  messaggioErrore.classList.remove("hidden", "errore");
  messaggioErrore.classList.add("successo");
  salvaToken.textContent = "Configurazione completata";
  salvaToken.disabled = true;
}
