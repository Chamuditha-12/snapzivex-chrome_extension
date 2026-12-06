import {
    AI_MODELS
} from "../config/ai-models.js";

import {
    createAICard,
    updateAICard
} from "../components/ai-card/ai-card.js";

import {
    createThemeToggle
} from "../components/theme-toggle/theme-toggle.js";

import {
    initializeTheme
} from "../services/theme-service.js";

import {
    getResults
} from "../services/result-service.js";

function renderThemeToggle() {
    const container = document.getElementById(
        "theme-toggle-container"
    );

    if (!container) {
        return;
    }

    container.replaceChildren(
        createThemeToggle()
    );
}

function renderAIModels(results) {
    const container = document.getElementById(
        "ai-models"
    );

    if (!container) {
        return;
    }

    const fragment =
        document.createDocumentFragment();

    AI_MODELS.forEach((model) => {
        const card = createAICard(model);

        const result = results.find(
            (item) => item.modelId === model.id
        );

        if (result) {
            updateAICard(
                card,
                result.state,
                result.message
            );
        }

        fragment.appendChild(card);
    });

    container.replaceChildren(fragment);
}

function updateGlobalStatus(results) {
    const status = document.getElementById(
        "analysis-status"
    );

    if (!status) {
        return;
    }

    status.textContent = results.length > 0
        ? "Analysis complete"
        : "No analysis results";
}

async function initializePopup() {
    initializeTheme();

    renderThemeToggle();

    const results = await getResults();

    renderAIModels(results);

    updateGlobalStatus(results);
}

initializePopup().catch(console.error);