import { PRIVACY_CONFIG } from "../config/privacy-config.js";

const key = PRIVACY_CONFIG.CONSENT_STORAGE_KEY;

export function normalizeTestOrigin(value) {
    if (typeof value !== "string") {
        return null;
    }
    try {
        const url = new URL(value);
        const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
        if (url.username || url.password ||
            (url.protocol !== "https:" && !(url.protocol === "http:" && loopback))) {
            return null;
        }
        return url.origin;
    } catch {
        return null;
    }
}

export function isCurrentConsent(consent) {
    return consent?.approved === true &&
        consent.version === PRIVACY_CONFIG.CONSENT_VERSION &&
        Array.isArray(consent.origins) && consent.origins.length > 0;
}

export function isApprovedPage(consent, url) {
    const origin = normalizeTestOrigin(url);
    return Boolean(origin && isCurrentConsent(consent) && consent.origins.includes(origin));
}

export async function getSharingConsent() {
    const data = await chrome.storage.local.get(key);
    return data[key];
}

export async function grantSharingConsent(addresses) {
    const origins = addresses.map(normalizeTestOrigin);
    if (!origins.length || origins.includes(null)) {
        throw new Error("Enter an HTTPS test origin or an HTTP loopback test origin.");
    }
    await chrome.storage.local.set({
        [key]: {
            approved: true,
            version: PRIVACY_CONFIG.CONSENT_VERSION,
            origins: [...new Set(origins)]
        }
    });
}

export async function revokeSharingConsent() {
    await chrome.storage.local.remove(key);
}
