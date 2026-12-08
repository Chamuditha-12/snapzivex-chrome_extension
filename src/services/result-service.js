import { APP_CONFIG } from "../config/app-config.js";

export const TAKE_RESULTS = "takeAnalysisResults";
export const RESULTS_POPUP_PORT = "snapzivexResultsPopup";

export function getResultsPath(id, tabId) {
    return APP_CONFIG.POPUP_PATH + "?" + new URLSearchParams({ results: id, tab: tabId });
}

export async function getResults(id) {
    const response = await chrome.runtime.sendMessage({ action: TAKE_RESULTS, id });
    if (response?.error) throw new Error("Unable to retrieve results.");
    return response?.results ?? [];
}
