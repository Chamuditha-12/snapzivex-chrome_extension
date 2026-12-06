import { APP_CONFIG } from "../config/app-config.js";

export const TAKE_RESULTS = "takeAnalysisResults";

export function getResultsPath(id, tab = false) {
    const params = new URLSearchParams({ results: id });
    if (tab) {
        params.set("view", "tab");
    }
    return APP_CONFIG.POPUP_PATH + "?" + params;
}

export async function getResults(id) {
    const response = await chrome.runtime.sendMessage({ action: TAKE_RESULTS, id }).catch(() => null);
    return response?.results ?? [];
}
