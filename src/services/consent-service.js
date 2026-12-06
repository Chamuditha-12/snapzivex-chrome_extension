import { PRIVACY_CONFIG } from "../config/privacy-config.js";

const key = PRIVACY_CONFIG.CONSENT_STORAGE_KEY;

export function normalizeTestPage(value) {
    if (typeof value !== "string" || /[?#]/.test(value)) {
        return null;
    }
    try {
        const url = new URL(value);
        const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
        if (url.username || url.password ||
            (url.protocol !== "https:" && !(url.protocol === "http:" && loopback))) {
            return null;
        }
        return url.href;
    } catch {
        return null;
    }
}

export function isCurrentConsent(consent) {
    return consent?.approved === true &&
        consent.version === PRIVACY_CONFIG.CONSENT_VERSION &&
        Array.isArray(consent.pages) && consent.pages.length > 0;
}

export function isApprovedPage(consent, url) {
    const page = normalizeTestPage(url);
    return Boolean(page && isCurrentConsent(consent) && consent.pages.includes(page));
}

export async function getSharingConsent() {
    const data = await chrome.storage.local.get(key);
    return data[key];
}

export async function grantSharingConsent(addresses) {
    const pages = addresses.map(normalizeTestPage);
    if (!pages.length || pages.includes(null)) {
        throw new Error("Enter an exact HTTPS or local test page URL without a query or fragment.");
    }
    await chrome.storage.local.set({
        [key]: {
            approved: true,
            version: PRIVACY_CONFIG.CONSENT_VERSION,
            pages: [...new Set(pages)]
        }
    });
}

export async function revokeSharingConsent() {
    await chrome.storage.local.remove(key);
}
