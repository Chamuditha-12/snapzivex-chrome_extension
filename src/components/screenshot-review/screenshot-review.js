export function createScreenshotReview(
    screenshot,
    onConfirm,
    onCancel
) {
    const container = document.createElement("section");

    container.className =
        "glass-surface screenshot-review";

    const heading = document.createElement("h2");
    heading.textContent = "Review screenshot";

    const preview = document.createElement("img");

    preview.className = "screenshot-preview";
    preview.decoding = "async";
    preview.src = screenshot;
    preview.alt = "Screenshot selected for analysis";

    const description = document.createElement("p");

    description.textContent =
        "In live mode, this screenshot may be sent to Claude and DeepSeek models that support images. Cancel if you see personal or confidential information.";

    const confirm = document.createElement("button");

    confirm.type = "button";
    confirm.className = "review-confirm";
    confirm.textContent = "Confirm and analyze";

    const cancel = document.createElement("button");

    cancel.type = "button";
    cancel.className = "review-cancel";
    cancel.textContent = "Cancel";

    confirm.addEventListener("click", onConfirm);
    cancel.addEventListener("click", onCancel);

    container.append(
        heading,
        preview,
        description,
        confirm,
        cancel
    );

    return container;
}
