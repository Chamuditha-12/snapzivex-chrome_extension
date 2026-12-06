import {
    APP_CONFIG
} from "../config/app-config.js";

export async function saveResults(results) {
    await chrome.storage.session.set({
        [APP_CONFIG.RESULTS_STORAGE_KEY]: results
    });
}

export async function getResults() {
    const data = await chrome.storage.session.get(
        APP_CONFIG.RESULTS_STORAGE_KEY
    );

    return data[APP_CONFIG.RESULTS_STORAGE_KEY] ?? [];
}

export async function clearResults() {
    await chrome.storage.session.remove(
        APP_CONFIG.RESULTS_STORAGE_KEY
    );
}