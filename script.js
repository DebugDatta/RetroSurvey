/* ==========================================================================
   A Day in Your Life - survey logic
   Vanilla JS, no build step. Single responsibility areas:
     1. CONFIG            - deployment-specific settings
     2. STATE + STORAGE    - in-memory state + sessionStorage persistence
     3. STEP DEFINITIONS   - ordered list of steps, built from <template>s
     4. RENDERING          - paint the active step into the DOM
     5. VALIDATION         - per-step required-field checks
     6. NAVIGATION         - next/back/terminate transitions
     7. RANDOMIZATION      - scenario condition assignment
     8. SUBMISSION         - payload build + fetch to Apps Script
   ========================================================================== */

(function () {
  "use strict";

  /* ------------------------------------------------------------------
     1. CONFIG
     Replace ENDPOINT_URL with your deployed Google Apps Script Web App
     URL (see README.md → "Connect the frontend to the backend").
     It is safe to expose this URL publicly: it only accepts the fields
     this form sends and never grants read/edit access to the sheet.
  ------------------------------------------------------------------- */
  const CONFIG = {
    ENDPOINT_URL: "https://script.google.com/macros/s/AKfycbzlTadqju796EZRd7GkHsUnO6g39tkbkeJrkpc2-vvdAqJnDBkdtnO0XHAMtzqkyQkP1A/exec",
    STORAGE_KEY: "loolb_survey_v7",
  };

  /* ------------------------------------------------------------------
     2. STATE + STORAGE
  ------------------------------------------------------------------- */
  const defaultState = () => ({
    stepIndex: 0,
    responses: {},
    condition: null,       // "A" (treatment) | "B" (control), assigned once
    responseId: null,
    startedAt: null,
    completed: false,
    terminated: false,
  });

  let state = loadState() || defaultState();

  function loadState() {
    try {
      const raw = sessionStorage.getItem(CONFIG.STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") return parsed;
    } catch (e) {
      /* corrupted or inaccessible storage, start fresh */
    }
    return null;
  }

  function saveState() {
    try {
      sessionStorage.setItem(CONFIG.STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      /* storage unavailable (private browsing, quota), survey still works,
         it just won't survive a refresh */
    }
  }

  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return "resp-" + Date.now() + "-" + Math.random().toString(36).slice(2, 10);
  }

  /* ------------------------------------------------------------------
     3. STEP DEFINITIONS
     Order mirrors the approved questionnaire. Each template in the
     document carries data-step / data-section used here.
  ------------------------------------------------------------------- */
  const templates = Array.from(document.querySelectorAll("#step-templates template"));
  const STEPS = templates.map((t) => ({
    key: t.getAttribute("data-step"),
    section: t.getAttribute("data-section"),
    el: t,
  }));
  const STEP_COUNT = STEPS.length;

  /* ------------------------------------------------------------------
     DOM references
  ------------------------------------------------------------------- */
  const screens = {
    landing: document.getElementById("screen-landing"),
    survey: document.getElementById("screen-survey"),
    terminate: document.getElementById("screen-terminate"),
    error: document.getElementById("screen-error"),
    submitting: document.getElementById("screen-submitting"),
    complete: document.getElementById("screen-complete"),
  };
  const card = document.getElementById("question-card");
  const btnBack = document.getElementById("btn-back");
  const btnNext = document.getElementById("btn-next");
  const btnStart = document.getElementById("btn-start");
  const btnRetry = document.getElementById("btn-retry");
  const errorBanner = document.getElementById("error-banner");
  const progressFill = document.getElementById("progress-fill");
  const progressTrack = document.getElementById("progress-track");
  const progressLabel = document.getElementById("progress-label");
  const form = document.getElementById("survey-form");

  function showScreen(name) {
    Object.values(screens).forEach((s) => s.classList.remove("is-active"));
    screens[name].classList.add("is-active");
    window.scrollTo(0, 0);
  }

  /* ------------------------------------------------------------------
     4. RENDERING
  ------------------------------------------------------------------- */
  function renderStep() {
    const step = STEPS[state.stepIndex];
    card.innerHTML = "";
    const content = step.el.content.cloneNode(true);
    card.appendChild(content);

    hydrateLikerts(card);
    hydrateScenario(card, step);
    hydrateWishlistExclusivity(card);
    restoreAnswers(card, step);
    attachLiveValidationClear(card);

    // progress + nav labels
    const pct = Math.round((state.stepIndex / (STEP_COUNT - 1)) * 100);
    progressFill.style.width = pct + "%";
    progressTrack.setAttribute("aria-valuenow", String(pct));
    progressLabel.textContent = `Step ${state.stepIndex + 1} of ${STEP_COUNT}`;
    btnBack.hidden = false;
    btnNext.textContent = state.stepIndex === STEP_COUNT - 1 ? "Submit" : "Next";
    hideError();

    saveState();
  }

  function hydrateLikerts(root) {
    root.querySelectorAll(".likert").forEach((el) => {
      const name = el.getAttribute("data-name");
      const low = el.getAttribute("data-low");
      const high = el.getAttribute("data-high");
      el.innerHTML = "";
      for (let v = 1; v <= 5; v++) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "likert-btn";
        btn.textContent = String(v);
        btn.setAttribute("aria-pressed", "false");
        btn.setAttribute("aria-label", `${v}${v === 1 ? ": " + low : v === 5 ? ": " + high : ""}`);
        btn.dataset.value = String(v);
        btn.addEventListener("click", () => {
          el.querySelectorAll(".likert-btn").forEach((b) => b.setAttribute("aria-pressed", "false"));
          btn.setAttribute("aria-pressed", "true");
          state.responses[name] = v;
          saveState();
          hideError();
        });
        el.appendChild(btn);
      }
      const labels = document.createElement("div");
      labels.className = "likert-scale-labels";
      labels.innerHTML = `<span>${low}</span><span>${high}</span>`;
      el.insertAdjacentElement("afterend", labels);
    });
  }

  function hydrateScenario(root, step) {
    if (step.key !== "scenario") return;
    const textEl = root.querySelector("#scenario-text");
    const heading = root.querySelector("#scenario-heading");
    const copy = SCENARIOS[state.condition];
    heading.textContent = "Picture this";
    textEl.textContent = copy;
  }

  function hydrateWishlistExclusivity(root) {
    const group = root.querySelector('.options[data-field="wishlist"]');
    if (!group) return;
    const noneBox = root.querySelector("#wishlist-none");
    const others = Array.from(group.querySelectorAll('input[type="checkbox"]')).filter((i) => i !== noneBox);

    noneBox?.addEventListener("change", () => {
      if (noneBox.checked) others.forEach((o) => (o.checked = false));
      syncWishlistState(group);
    });
    others.forEach((o) =>
      o.addEventListener("change", () => {
        if (o.checked && noneBox) noneBox.checked = false;
        syncWishlistState(group);
      })
    );
  }

  function syncWishlistState(group) {
    const checked = Array.from(group.querySelectorAll('input[type="checkbox"]:checked')).map((i) => i.value);
    state.responses.wishlist = checked;
    saveState();
    hideError();
  }

  function restoreAnswers(root, step) {
    const key = step.key;

    if (key === "age") {
      const input = root.querySelector('input[name="age"]');
      if (state.responses.age !== undefined) input.value = String(state.responses.age);
      input.addEventListener("input", () => {
        state.responses.age = input.value;
        saveState();
        hideError();
      });
    }

    if (["consent", "device_usage"].includes(key)) {
      const fieldMap = { consent: "consent", device_usage: "device_usage" };
      const field = fieldMap[key];
      const val = state.responses[field];
      if (val) {
        const input = root.querySelector(`input[name="${field}"][value="${val}"]`);
        if (input) input.checked = true;
      }
      root.querySelectorAll(`input[name="${field}"]`).forEach((inp) =>
        inp.addEventListener("change", () => {
          state.responses[field] = inp.value;
          saveState();
          hideError();
        })
      );
    }

    if (key === "wishlist") {
      const saved = state.responses.wishlist || [];
      root.querySelectorAll('input[name="wishlist"]').forEach((inp) => {
        inp.checked = saved.includes(inp.value);
      });
    }

    // likerts: restore selected button state
    root.querySelectorAll(".likert").forEach((el) => {
      const name = el.getAttribute("data-name");
      const val = state.responses[name];
      if (val) {
        const btn = el.querySelector(`.likert-btn[data-value="${val}"]`);
        if (btn) btn.setAttribute("aria-pressed", "true");
      }
    });
  }

  function attachLiveValidationClear(root) {
    root.addEventListener("input", hideError, { once: false });
  }

  function hideError() {
    errorBanner.hidden = true;
    errorBanner.textContent = "";
  }
  function showError(msg) {
    errorBanner.textContent = msg;
    errorBanner.hidden = false;
  }

  /* ------------------------------------------------------------------
     5. VALIDATION
  ------------------------------------------------------------------- */
  function validateCurrentStep() {
    const step = STEPS[state.stepIndex];
    switch (step.key) {
      case "consent":
        return state.responses.consent ? true : fail("Please choose an option to continue.");
      case "age": {
        const value = card.querySelector('input[name="age"]').value;
        return value !== "" && Number.isInteger(Number(value))
          ? true
          : fail("Please enter a whole number to continue.");
      }
      case "device_usage":
        return state.responses.device_usage ? true : fail("Please choose an option to continue.");
      case "retro_baseline":
        return state.responses.q16 ? true : fail("Please select a rating from 1 to 5.");
      case "fatigue_block":
        return ["q4", "q5", "q6"].every((f) => state.responses[f]) ? true : fail("Please rate all three statements.");
      case "nostalgia_block":
        return ["q7", "q8", "q9"].every((f) => state.responses[f]) ? true : fail("Please rate all three statements.");
      case "attention_check":
        return state.responses.q10 ? true : fail("Please select a rating from 1 to 5.");
      case "purchase_block":
        return ["q11", "q12", "q13"].every((f) => state.responses[f]) ? true : fail("Please rate all three statements.");
      case "manipulation_check":
        return state.responses.q14 ? true : fail("Please select a rating from 1 to 5.");
      case "wishlist":
        return (state.responses.wishlist || []).length > 0 ? true : fail("Please select at least one option (or “None of the above”).");
      default:
        return true;
    }
  }
  function fail(msg) {
    showError(msg);
    return false;
  }

  /* ------------------------------------------------------------------
     6. NAVIGATION
  ------------------------------------------------------------------- */
  btnStart.addEventListener("click", () => {
    if (!state.startedAt) state.startedAt = new Date().toISOString();
    if (state.completed) {
      // a completed session shouldn't be replayed; just show the thank-you again
      showScreen("complete");
      return;
    }
    if (state.terminated) {
      showTerminate(state.terminateReason);
      return;
    }
    showScreen("survey");
    renderStep();
  });

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!validateCurrentStep()) return;
    advance();
  });

  btnBack.addEventListener("click", () => {
    if (state.stepIndex === 0) {
      showScreen("landing");
      return;
    }
    state.stepIndex -= 1;
    renderStep();
  });

  btnRetry.addEventListener("click", () => {
    showScreen("survey");
    submitResponse();
  });

  function advance() {
    const step = STEPS[state.stepIndex];

    if (step.key === "consent" && state.responses.consent === "no") {
      terminate();
      return;
    }
    // Assign condition when entering the scenario step, and only once.
    const nextIndex = state.stepIndex + 1;
    if (STEPS[nextIndex] && STEPS[nextIndex].key === "scenario" && !state.condition) {
      state.condition = Math.random() < 0.5 ? "A" : "B";
    }

    if (state.stepIndex === STEP_COUNT - 1) {
      submitResponse();
      return;
    }

    state.stepIndex = nextIndex;
    renderStep();
  }

  function terminate() {
    state.terminated = true;
    saveState();
    showTerminate();
  }
  function showTerminate() {
    showScreen("terminate");
  }

  /* ------------------------------------------------------------------
     7. RANDOMIZATION - scenario copy
     Wording must stay byte-identical to the approved instrument; only
     the *presentation structure* (card, type scale, spacing) is shared
     between conditions so neither looks more dramatic than the other.
  ------------------------------------------------------------------- */
  const SCENARIOS = {
    A: "You spend the day on your usual tasks, using your phone and laptop along the way and taking a short break in the afternoon. Throughout the day, notifications arrive every few minutes. Your feeds keep refreshing, and you switch repeatedly between messages, videos and updates from several apps, including during your break.",
    B: "You spend the day on your usual tasks, using your phone and laptop along the way and taking a short break in the afternoon. Throughout the day, a few notifications arrive. You check messages, videos and updates one at a time when you choose to, including during your break.",
  };

  /* ------------------------------------------------------------------
     8. SUBMISSION
  ------------------------------------------------------------------- */
  function buildPayload() {
    const r = state.responses;
    const wishlist = r.wishlist || [];
    const has = (v) => (wishlist.includes(v) ? 1 : 0);

    return {
      response_id: state.responseId || (state.responseId = uuid()),
      client_timestamp: new Date().toISOString(),
      consent: r.consent === "yes" ? "Yes" : "No",
      age: Number(r.age),
      eligible: true,
      digital_device_usage: r.device_usage,
      retro_product_interest_q16: r.q16,
      experimental_condition: state.condition === "A" ? "Treatment" : "Control",
      scenario_id: state.condition,
      manipulation_check_q14: r.q14,
      digital_fatigue_q4: r.q4,
      digital_fatigue_q5: r.q5,
      digital_fatigue_q6: r.q6,
      vicarious_nostalgia_q7: r.q7,
      vicarious_nostalgia_q8: r.q8,
      vicarious_nostalgia_q9: r.q9,
      attention_check_q10: r.q10,
      attention_check_passed: Number(r.q10) === 4 ? 1 : 0,
      purchase_intention_q11: r.q11,
      purchase_intention_q12: r.q12,
      purchase_intention_q13: r.q13,
      retro_technology_interest: has("retro_tech"),
      retro_fashion_interest: has("retro_fashion"),
      retro_entertainment_interest: has("retro_entertainment"),
      retro_accessory_interest: has("retro_accessories"),
      retro_room_decor_interest: has("retro_decor"),
      none_of_the_above: has("none"),
      completion_status: "Completed",
    };
  }

  async function submitResponse() {
    if (!validateCurrentStep()) return;
    showScreen("submitting");

    const payload = buildPayload();

    if (!CONFIG.ENDPOINT_URL || CONFIG.ENDPOINT_URL.indexOf("PASTE_YOUR") === 0) {
      // Not configured yet - fail safely with the retry/error screen rather
      // than pretending the response was recorded.
      console.error("Survey endpoint is not configured. Set CONFIG.ENDPOINT_URL in script.js.");
      showScreen("error");
      return;
    }

    try {
      const res = await fetch(CONFIG.ENDPOINT_URL, {
        method: "POST",
        // text/plain avoids a CORS preflight against Apps Script, which
        // does not implement OPTIONS. The backend still parses this as JSON.
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) throw new Error("Bad response status: " + res.status);
      const data = await res.json().catch(() => ({ status: "ok" }));
      if (data && data.status === "error") throw new Error(data.message || "Backend reported an error");

      state.completed = true;
      saveState();
      showScreen("complete");
    } catch (err) {
      console.error("Submission failed:", err);
      showScreen("error");
    }
  }

  function setupEmailCopyButtons() {
    document.addEventListener("click", (event) => {
      const clickedDisclosure = event.target instanceof Element
        ? event.target.closest(".email-disclosure")
        : null;
      document.querySelectorAll(".email-disclosure[open]").forEach((disclosure) => {
        if (disclosure !== clickedDisclosure) disclosure.open = false;
      });
    });

    document.querySelectorAll("[data-copy-email]").forEach((button) => {
      button.addEventListener("click", async () => {
        const status = button.parentElement.querySelector(".email-copy__status");
        status.textContent = "";
        try {
          await navigator.clipboard.writeText(button.dataset.copyEmail);
          status.textContent = "Email copied to clipboard.";
          window.setTimeout(() => {
            button.closest(".email-disclosure").open = false;
            status.textContent = "";
          }, 1000);
        } catch (error) {
          console.error("Could not copy email address:", error);
          status.textContent = "Copy failed. Select the email address above to copy it.";
        }
      });
    });
  }

  /* ------------------------------------------------------------------
     Boot
  ------------------------------------------------------------------- */
  (function init() {
    setupEmailCopyButtons();
    if (state.completed) {
      showScreen("complete");
    } else if (state.terminated) {
      showTerminate();
    }
    // Otherwise we stay on the landing screen until "Start survey" is clicked.
    // If the respondent refreshed mid-survey, resume exactly where they left off:
    if (!state.completed && !state.terminated && state.stepIndex > 0) {
      btnStart.textContent = "Resume survey";
    }
  })();
})();