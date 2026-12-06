import { AI_MODELS } from "../config/ai-models.js";
import { PRIVACY_CONFIG } from "../config/privacy-config.js";
import { RESPONSE_STATES } from "../config/response-states.js";
import { analyzeScreenshot } from "../services/ai-service.js";
import { BackendAuthenticationError } from "../services/api-client.js";
import { getAccessToken } from "../services/auth-service.js";
import { captureVisibleTab } from "../services/capture-service.js";
import { getSharingConsent, isApprovedPage, isCurrentConsent } from "../services/consent-service.js";
import { openResultsPopup, takeResults, trackResultsPopup } from "../services/popup-service.js";
import { isSafeActiveTab } from "../services/test-page-service.js";

let activeAnalysis;
const unsafePageTitle = "Snapzivex: this page cannot be captured safely";

function badge(tabId, text, title) {
    return Promise.allSettled([
        chrome.action.setBadgeText({ tabId, text }),
        chrome.action.setTitle({ tabId, title })
    ]);
}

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
        await badge(tab.id, "!", "Snapzivex: approve this exact test page in extension options");
        return;
    }
    if (!await getAccessToken()) {
        await badge(tab.id, "!", "Snapzivex: connect the backend in extension options");
        return;
    }
    if (!await isSafeActiveTab(tab) || signal.aborted) {
        if (!signal.aborted) await badge(tab.id, "!", unsafePageTitle);
        return;
    }

    await badge(tab.id, "", "Snapzivex");
    let results;
    try {
        signal.throwIfAborted();
        const screenshot = await captureVisibleTab(tab.windowId);
        if (!await isSafeActiveTab(tab) || !isApprovedPage(await getSharingConsent(), tab.url) || signal.aborted) {
            if (!signal.aborted) await badge(tab.id, "!", unsafePageTitle);
            return;
        }
        results = await analyzeScreenshot(screenshot, signal);
    } catch (error) {
        if (signal.aborted) return;
        results = errorResults(error instanceof BackendAuthenticationError
            ? "Connect the backend in Snapzivex settings and try again."
            : "Unable to complete analysis.");
    }
    await openResultsPopup(tab, results, signal);
}

chrome.action.onClicked.addListener(tab => {
    if (activeAnalysis || !Number.isInteger(tab.id)) {
        return;
    }
    const controller = new AbortController();
    activeAnalysis = { tab, controller };
    analyzeTab(tab, controller.signal).catch(() => {}).finally(() => {
        activeAnalysis = undefined;
    });
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    const results = takeResults(message, sender);
    if (results) sendResponse({ results });
    return false;
});

chrome.runtime.onConnect.addListener(trackResultsPopup);

chrome.tabs.onActivated.addListener(({ windowId, tabId }) => {
    const task = activeAnalysis;
    if (task?.tab.windowId === windowId && task.tab.id !== tabId) {
        task.controller.abort();
    }
});

chrome.tabs.onUpdated.addListener((tabId, change) => {
    const task = activeAnalysis;
    if (task?.tab.id === tabId && (change.status === "loading" || ("url" in change && change.url !== task.tab.url))) {
        task.controller.abort();
    }
});

chrome.tabs.onRemoved.addListener(tabId => {
    if (activeAnalysis?.tab.id === tabId) activeAnalysis.controller.abort();
});

chrome.storage.local.onChanged.addListener(changes => {
    const task = activeAnalysis;
    const change = changes[PRIVACY_CONFIG.CONSENT_STORAGE_KEY];
    if (task && change && !isApprovedPage(change.newValue, task.tab.url)) task.controller.abort();
});
