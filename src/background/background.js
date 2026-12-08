import { AI_MODELS } from "../config/ai-models.js";
import { PRIVACY_CONFIG } from "../config/privacy-config.js";
import { RESPONSE_STATES } from "../config/response-states.js";
import { analyzeScreenshot } from "../services/ai-service.js";
import { BackendAuthenticationError } from "../services/api-client.js";
import { getAccessToken } from "../services/auth-service.js";
import { captureVisibleTab } from "../services/capture-service.js";
import { getSharingConsent, isApprovedPage, isCurrentConsent } from "../services/consent-service.js";
import {
    discardResults, openResultsPopup, retryPendingPopup, setToolbarStatus, takeResults, trackResultsPopup
} from "../services/popup-service.js";
import { TAKE_RESULTS } from "../services/result-service.js";
import { getSafeDocumentId } from "../services/test-page-service.js";

let activeAnalysis;
const unsafePageTitle = "Snapzivex: use a visible practice page without sensitive fields or embedded content";

function errorResults(message) {
    return AI_MODELS.map(model => ({
        modelId: model.id,
        state: RESPONSE_STATES.ERROR,
        message
    }));
}

async function analyzeTab(tab, signal) {
    const consent = await getSharingConsent();
    if (!isCurrentConsent(consent)) {
        if (!signal.aborted) await chrome.runtime.openOptionsPage();
        return;
    }
    if (tab.incognito || !isApprovedPage(consent, tab.url)) {
        await setToolbarStatus(tab.id, "!", "Snapzivex: use an approved test origin outside incognito");
        return;
    }
    if (!await getAccessToken()) {
        await setToolbarStatus(tab.id, "!", "Snapzivex: connect the backend in extension options");
        return;
    }
    const documentId = await getSafeDocumentId(tab);
    if (!documentId || signal.aborted) {
        if (!signal.aborted) await setToolbarStatus(tab.id, "!", unsafePageTitle);
        return;
    }

    await setToolbarStatus(tab.id, "", "Snapzivex");
    let screenshot;
    try {
        signal.throwIfAborted();
        screenshot = await captureVisibleTab(tab.windowId);
    } catch {
        await openResultsPopup(tab, errorResults("Screenshot capture failed. Keep the practice tab visible and try again."), signal);
        return;
    }

    if (signal.aborted || await getSafeDocumentId(tab) !== documentId ||
        !isApprovedPage(await getSharingConsent(), tab.url)) {
        if (!signal.aborted) await setToolbarStatus(tab.id, "!", unsafePageTitle);
        return;
    }

    let results;
    try {
        results = await analyzeScreenshot(screenshot, signal);
    } catch (error) {
        if (signal.aborted) return;
        results = errorResults(error instanceof BackendAuthenticationError
            ? "Connect the backend in Snapzivex settings and try again."
            : "The backend did not return results. Check that it is running and try again.");
    }
    await openResultsPopup(tab, results, signal);
}

chrome.action.onClicked.addListener(tab => {
    if (activeAnalysis || !Number.isInteger(tab.id)) {
        return;
    }
    const controller = new AbortController();
    activeAnalysis = { tab, controller };
    retryPendingPopup(tab).then(retried => {
        if (!retried && !controller.signal.aborted) return analyzeTab(tab, controller.signal);
    }).catch(() => {
        if (!controller.signal.aborted) {
            return setToolbarStatus(tab.id, "!", "Snapzivex could not complete the request. Click to retry.");
        }
    }).finally(() => {
        activeAnalysis = undefined;
    });
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message?.action !== TAKE_RESULTS) return false;
    takeResults(message, sender).then(
        results => sendResponse({ results }),
        () => sendResponse({ error: true })
    );
    return true;
});

chrome.runtime.onConnect.addListener(trackResultsPopup);

chrome.tabs.onActivated.addListener(({ windowId, tabId }) => {
    const task = activeAnalysis;
    if (task?.tab.windowId === windowId && task.tab.id !== tabId) {
        task.controller.abort();
    }
});

chrome.tabs.onUpdated.addListener((tabId, change) => {
    if (change.status !== "loading" && !("url" in change)) return;
    const task = activeAnalysis;
    if (task?.tab.id === tabId) task.controller.abort();
    discardResults(tabId).catch(() => {});
});

chrome.tabs.onRemoved.addListener(tabId => {
    if (activeAnalysis?.tab.id === tabId) activeAnalysis.controller.abort();
    discardResults(tabId).catch(() => {});
});

chrome.storage.local.onChanged.addListener(changes => {
    const change = changes[PRIVACY_CONFIG.CONSENT_STORAGE_KEY];
    if (!change) return;
    const task = activeAnalysis;
    if (task && !isApprovedPage(change.newValue, task.tab.url)) task.controller.abort();
    discardResults().catch(() => {});
});
