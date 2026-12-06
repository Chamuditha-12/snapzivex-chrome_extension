import { PRIVACY_CONFIG } from "../config/privacy-config.js";

export async function hasSharingConsent() {
    const data = await chrome.storage.local.get(
        PRIVACY_CONFIG.CONSENT_STORAGE_KEY
    );

    const consent =
        data[PRIVACY_CONFIG.CONSENT_STORAGE_KEY];

    return isCurrentConsent(consent);
}

export function isCurrentConsent(consent) {
    return (
        consent?.approved === true &&
        consent?.version === PRIVACY_CONFIG.CONSENT_VERSION
    );
}

export async function grantSharingConsent() {
    await chrome.storage.local.set({
        [PRIVACY_CONFIG.CONSENT_STORAGE_KEY]: {
            approved: true,

            version: PRIVACY_CONFIG.CONSENT_VERSION,

            providers: [...PRIVACY_CONFIG.PROVIDERS],

            timestamp: new Date().toISOString()
        }
    });
}

export async function revokeSharingConsent() {
    await chrome.storage.local.remove(
        PRIVACY_CONFIG.CONSENT_STORAGE_KEY
    );
}
