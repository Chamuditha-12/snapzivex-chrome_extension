import {
    getSavedTheme,
    getNextTheme,
    applyTheme,
    saveTheme
} from "../../services/theme-service.js";

const THEME_ICONS = {
    dark: "☾",
    light: "☀",
    system: "▣"
};

export function createThemeToggle() {
    const button = document.createElement("button");

    button.type = "button";
    button.className =
        "theme-toggle glass-surface glass-interactive";

    function updateButton() {
        const theme = getSavedTheme();

        button.textContent = THEME_ICONS[theme];

        button.title = `Current theme: ${theme}`;

        button.setAttribute(
            "aria-label",
            `Current theme: ${theme}. Change theme.`
        );
    }

    button.addEventListener("click", () => {
        const nextTheme = getNextTheme(
            getSavedTheme()
        );

        saveTheme(nextTheme);
        applyTheme(nextTheme);
        updateButton();
    });

    updateButton();

    return button;
}