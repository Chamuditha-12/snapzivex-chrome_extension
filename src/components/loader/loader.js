export function createSpinner() {
    const spinner = document.createElement("span");

    spinner.className = "loader-spinner";
    spinner.setAttribute("aria-hidden", "true");

    return spinner;
}

export function createSkeleton(lineCount = 2) {
    const skeleton = document.createElement("div");

    skeleton.className = "skeleton-container";
    skeleton.setAttribute("aria-hidden", "true");

    for (let index = 0; index < lineCount; index++) {
        const line = document.createElement("div");

        line.className = "skeleton-line";

        skeleton.appendChild(line);
    }

    return skeleton;
}