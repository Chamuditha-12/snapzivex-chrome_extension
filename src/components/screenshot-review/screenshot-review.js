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
    preview.src = screenshot;
    preview.alt = "Screenshot selected for analysis";

    const description = document.createElement("p");

    description.textContent =
        "Confirm that this screenshot is safe to share with Claude and DeepSeek.";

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