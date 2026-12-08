import { AI_MODELS } from "../config/ai-models.js";
import { RESPONSE_STATES } from "../config/response-states.js";
import { createAICard } from "../components/ai-card/ai-card.js";
import { createThemeToggle } from "../components/theme-toggle/theme-toggle.js";
import { getPopupContent } from "../services/result-service.js";
import { initializeTheme } from "../services/theme-service.js";

const statusText = document.getElementById("analysis-status");
const indicator = document.querySelector(".status-indicator");

function setStatus(message, state) {
    statusText.textContent = message;
    indicator.dataset.state = state;
}

async function showResults(id) {
    const content = id ? await getPopupContent(id) : undefined;
    if (content?.notice) {
        setStatus(content.notice, "error");
        if (content.showSettings) {
            const settingsButton = document.getElementById("open-settings");
            settingsButton.hidden = false;
            settingsButton.addEventListener("click", async () => {
                try {
                    await chrome.runtime.openOptionsPage();
                } catch {
                    setStatus("Open Snapzivex options from chrome://extensions.", "error");
                }
            });
        }
        console.debug("[Snapzivex] Popup opened");
        return;
    }
    const results = content?.results ?? [];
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
    console.debug("[Snapzivex] Popup opened");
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
    try {
        initializeTheme();
        document.getElementById("theme-toggle-container").replaceChildren(createThemeToggle());
    } catch {
        console.debug("[Snapzivex] Saved theme unavailable");
    }
    const id = new URLSearchParams(location.search).get("results");
    await showResults(id);
}

initializePopup().catch(() => setStatus("Unable to read analysis results. Close this popup and try again.", "error"));
