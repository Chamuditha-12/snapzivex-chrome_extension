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
    status.textContent = "Idle";

    const response = document.createElement("p");
    response.className = "ai-model-response";
    response.textContent = "Awaiting analysis...";
    response.setAttribute("aria-live", "polite");

    header.append(icon, name, status);
    card.append(header, response);

    return card;
}