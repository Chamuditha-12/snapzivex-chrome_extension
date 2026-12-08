import { AI_MODELS } from "../config/ai-models.js";
import { RESPONSE_STATES } from "../config/response-states.js";
import { createAICard } from "../components/ai-card/ai-card.js";
import { createThemeToggle } from "../components/theme-toggle/theme-toggle.js";
import { getResults, RESULTS_POPUP_PORT } from "../services/result-service.js";
import { initializeTheme } from "../services/theme-service.js";

const statusText = document.getElementById("analysis-status");
const indicator = document.querySelector(".status-indicator");

function setStatus(message, state) {
    statusText.textContent = message;
    indicator.dataset.state = state;
}

async function showResults(id) {
    const results = id ? await getResults(id) : [];
    if (results.length === 0) {
        setStatus(id ? "Results expired or already opened. Click the toolbar icon to try again." :
            "No analysis results", id ? "warning" : "idle");
        return;
    }

    const cards = AI_MODELS.map(model => createAICard(
        model, results.find(item => item.modelId === model.id)
    ));
    const modelList = document.getElementById("ai-models");
    modelList.replaceChildren(...cards);
    window.addEventListener("pagehide", () => {
        modelList.replaceChildren();
        setStatus("No analysis results", "idle");
    }, { once: true });
    const successful = results.filter(result => result.state === RESPONSE_STATES.SUCCESS).length;

    if (successful === results.length) {
        setStatus("Analysis complete", "success");
    } else if (results.every(result => result.state === RESPONSE_STATES.SKIPPED)) {
        setStatus("No configured model accepts screenshots", "warning");
    } else if (successful === 0) {
        setStatus("Analysis failed", "error");
    } else {
        setStatus("Analysis partially complete", "warning");
    }
}

async function initializePopup() {
    initializeTheme();
    document.getElementById("theme-toggle-container").replaceChildren(createThemeToggle());
    const id = new URLSearchParams(location.search).get("results");
    if (id) {
        const port = chrome.runtime.connect({ name: RESULTS_POPUP_PORT });
        window.addEventListener("pagehide", () => port.disconnect(), { once: true });
    }
    await showResults(id);
}

initializePopup().catch(() => setStatus("Unable to read analysis results. Close this popup and try again.", "error"));
