import {
    THEMES,
    THEME_ORDER,
    DEFAULT_THEME,
    THEME_STORAGE_KEY
} from "../config/themes.js";

const systemPreference = window.matchMedia(
    "(prefers-color-scheme: dark)"
);

export function getSavedTheme() {
    const savedTheme = localStorage.getItem(
        THEME_STORAGE_KEY
    );

    return THEME_ORDER.includes(savedTheme)
        ? savedTheme
        : DEFAULT_THEME;
}

export function resolveTheme(theme) {
    if (theme === THEMES.SYSTEM) {
        return systemPreference.matches
            ? THEMES.DARK
            : THEMES.LIGHT;
    }

    return theme;
}

export function applyTheme(theme) {
    const resolvedTheme = resolveTheme(theme);

    document.documentElement.dataset.theme =
        resolvedTheme;
}

export function saveTheme(theme) {
    localStorage.setItem(
        THEME_STORAGE_KEY,
        theme
    );
}

export function getNextTheme(currentTheme) {
    const currentIndex =
        THEME_ORDER.indexOf(currentTheme);

    const nextIndex =
        (currentIndex + 1) % THEME_ORDER.length;

    return THEME_ORDER[nextIndex];
}

export function initializeTheme() {
    applyTheme(getSavedTheme());

    systemPreference.addEventListener(
        "change",
        () => {
            if (getSavedTheme() === THEMES.SYSTEM) {
                applyTheme(THEMES.SYSTEM);
            }
        }
    );
}