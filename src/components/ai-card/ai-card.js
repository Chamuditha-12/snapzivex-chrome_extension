import {
    RESPONSE_STATES,
    RESPONSE_STATUS_LABELS
} from "../../config/response-states.js";

import {
    createSpinner,
    createSkeleton
} from "../loader/loader.js";

export function createAICard(model) {
    const card = document.createElement("article");

    card.className = "ai-card glass-surface";
    card.dataset.modelId = model.id;

    const header = document.createElement("div");
    header.className = "ai-card-header";

    const icon = document.createElement("span");

    icon.className = "ai-model-icon";
    icon.textContent = model.initials;
    icon.style.setProperty("--model-color", model.color);
    icon.setAttribute("aria-hidden", "true");

    const name = document.createElement("h2");

    name.className = "ai-model-name";
    name.textContent = model.name;

    const status = document.createElement("span");

    status.className = "ai-model-status";
    status.setAttribute("aria-live", "polite");

    const response = document.createElement("div");

    response.className = "ai-model-response";
    response.setAttribute("aria-live", "polite");

    header.append(icon, name, status);
    card.append(header, response);

    updateAICard(card, RESPONSE_STATES.IDLE);

    return card;
}

export function updateAICard(card, state, message = "") {
    const status = card.querySelector(
        ".ai-model-status"
    );

    const response = card.querySelector(
        ".ai-model-response"
    );

    card.dataset.state = state;

    status.replaceChildren();
    response.replaceChildren();

    status.textContent = RESPONSE_STATUS_LABELS[state];

    card.setAttribute(
        "aria-busy",
        String(state === RESPONSE_STATES.LOADING)
    );

    switch (state) {
        case RESPONSE_STATES.LOADING:
            status.prepend(createSpinner());
            response.appendChild(createSkeleton());
            break;

        case RESPONSE_STATES.SUCCESS:
            response.textContent = message;
            break;

        case RESPONSE_STATES.ERROR:
            response.textContent =
                message || "Unable to retrieve a response.";
            break;

        default:
            response.textContent = "Awaiting analysis...";
    }
}