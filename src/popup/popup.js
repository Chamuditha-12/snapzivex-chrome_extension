import { AI_MODELS } from "../config/ai-models.js";

import {
    createAICard
} from "../components/ai-card/ai-card.js";

import {
    createThemeToggle
} from "../components/theme-toggle/theme-toggle.js";

import {
    initializeTheme
} from "../services/theme-service.js";

function renderAIModels() {
    const container =
        document.getElementById("ai-models");

    if (!container) {
        return;
    }

    const fragment =
        document.createDocumentFragment();

    AI_MODELS.forEach((model) => {
        fragment.appendChild(createAICard(model));
    });

    container.replaceChildren(fragment);
}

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

function initializePopup() {
    initializeTheme();
    renderThemeToggle();
    renderAIModels();
}

initializePopup();