export const THEMES = Object.freeze({
    LIGHT: "light",
    DARK: "dark",
    SYSTEM: "system"
});

export const THEME_ORDER = [
    THEMES.DARK,
    THEMES.LIGHT,
    THEMES.SYSTEM
];

export const DEFAULT_THEME = THEMES.DARK;

export const THEME_STORAGE_KEY = "snapzivex-theme";