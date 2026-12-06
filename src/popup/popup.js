import { AI_MODELS } from "../config/ai-models.js";

import {
    createAICard
} from "../components/ai-card/ai-card.js";

function renderAIModels() {
    const container = document.getElementById("ai-models");

    if (!container) {
        return;
    }

    const fragment = document.createDocumentFragment();

    AI_MODELS.forEach((model) => {
        fragment.appendChild(createAICard(model));
    });

    container.replaceChildren(fragment);
}

function initializePopup() {
    renderAIModels();
}

initializePopup();