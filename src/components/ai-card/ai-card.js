import { RESPONSE_STATES, RESPONSE_STATUS_LABELS } from "../../config/response-states.js";

export function createAICard(model, result) {
    const state = result?.state ?? RESPONSE_STATES.IDLE;
    const card = document.createElement("article");
    card.className = "ai-card glass-surface";
    card.dataset.modelId = model.id;
    card.dataset.state = state;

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
    status.textContent = state === RESPONSE_STATES.SUCCESS && result.mode === "mock"
        ? "Mock result" : RESPONSE_STATUS_LABELS[state];

    const response = document.createElement("div");
    response.className = "ai-model-response";
    response.textContent = result?.message || (state === RESPONSE_STATES.ERROR
        ? "Unable to retrieve a response."
        : "Awaiting analysis...");

    header.append(icon, name, status);
    card.append(header, response);
    if (state === RESPONSE_STATES.SUCCESS && result.message) {
        const copy = document.createElement("button");
        copy.type = "button";
        copy.className = "ai-copy glass-interactive";
        copy.textContent = "Copy";
        copy.setAttribute("aria-label", `Copy ${model.name} response`);

        const feedback = document.createElement("span");
        feedback.className = "ai-copy-feedback";
        feedback.setAttribute("role", "status");
        copy.addEventListener("click", async () => {
            try {
                await navigator.clipboard.writeText(result.message);
                feedback.textContent = "Copied";
            } catch {
                feedback.textContent = "Copy failed. Select the response to copy it.";
            }
        });
        card.append(copy, feedback);
    }
    return card;
}
