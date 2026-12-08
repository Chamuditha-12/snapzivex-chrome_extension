import { AUTH_CONFIG } from "../config/auth-config.js";

export function normalizeAccessToken(token) {
    if (
        typeof token !== "string" ||
        !/^[a-f0-9]{64}$/i.test(token.trim())
    ) {
        throw new Error("Invalid access token.");
    }

    return token.trim();
}

export async function saveAccessToken(token) {
    await chrome.storage.session.set({ [AUTH_CONFIG.STORAGE_KEY]: normalizeAccessToken(token) });
}

export async function getAccessToken() {
    const data = await chrome.storage.session.get(
        AUTH_CONFIG.STORAGE_KEY
    );

    return data[AUTH_CONFIG.STORAGE_KEY] || "";
}

export async function removeAccessToken() {
    await chrome.storage.session.remove(
        AUTH_CONFIG.STORAGE_KEY
    );
}

export async function isAuthenticated() {
    return Boolean(await getAccessToken());
}
