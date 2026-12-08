import { AUTH_CONFIG } from "../config/auth-config.js";
import { PRIVACY_CONFIG } from "../config/privacy-config.js";
import { analyzeScreenshot } from "../services/ai-service.js";
import { BackendRequestError } from "../services/api-client.js";
import { getAccessToken } from "../services/auth-service.js";
import { captureVisibleTab, ScreenshotCaptureError } from "../services/capture-service.js";
import { getSharingConsent, isApprovedPage, isCurrentConsent } from "../services/consent-service.js";
import {
    discardResults, expirePendingResults, openResultsPopup, retryPendingPopup, setToolbarStatus, takeResults
} from "../services/popup-service.js";
import { TAKE_RESULTS } from "../services/result-service.js";
import { inspectActiveTab } from "../services/test-page-service.js";

let activeAnalysis;

async function analyzeTab(tab, signal) {
    const showNotice = (notice, showSettings = false) => openResultsPopup(tab, { notice, showSettings }, signal);
    const consent = await getSharingConsent();
    if (!isCurrentConsent(consent)) {
        if (signal.aborted) return;
        try {
            await chrome.runtime.openOptionsPage();
        } catch {
            await showNotice("Approve a test origin in Snapzivex settings before capturing.", true);
        }
        return;
    }
    if (tab.incognito) {
        return showNotice("Screenshot capture is blocked in incognito. Use a regular Chrome window.");
    }
    if (!isApprovedPage(consent, tab.url)) {
        return showNotice("This origin is unapproved. Open an approved synthetic practice page or review your settings.", true);
    }
    console.debug("[Snapzivex] Test origin validated");
    if (!await getAccessToken()) {
        return showNotice("No backend token is saved for this Chrome session. Open settings to connect.", true);
    }
    const { documentId, notice } = await inspectActiveTab(tab);
    if (!documentId) return showNotice(notice);

    let screenshot;
    try {
        signal.throwIfAborted();
        screenshot = await captureVisibleTab(tab.windowId);
        console.debug("[Snapzivex] Screenshot captured");
    } catch (error) {
        return showNotice(error instanceof ScreenshotCaptureError ? error.message : "Screenshot capture failed. Try again.");
    }

    if (signal.aborted) return;
    const recheck = await inspectActiveTab(tab);
    if (recheck.documentId !== documentId) {
        return showNotice(recheck.notice ?? "The practice page reloaded during capture. Try again.");
    }
    if (!isApprovedPage(await getSharingConsent(), tab.url)) {
        return showNotice("Screenshot approval changed during capture. Review Snapzivex settings.", true);
    }

    let results;
    try {
        results = await analyzeScreenshot(screenshot, signal);
    } catch (error) {
        return showNotice(error instanceof BackendRequestError ? error.message
            : "Unable to complete the analysis. Try again.", error instanceof BackendRequestError && error.status === 401);
    }
    await openResultsPopup(tab, { results }, signal);
}

async function runAnalysis(tab, signal) {
    if (await retryPendingPopup(tab, signal) || signal.aborted) return;
    await setToolbarStatus(tab.id, "", "Snapzivex");
    try {
        await analyzeTab(tab, signal);
    } catch {
        if (!signal.aborted) {
            await openResultsPopup(tab, { notice: "Snapzivex could not complete this request. Try again." }, signal);
        }
    }
}

chrome.action.onClicked.addListener(tab => {
    console.debug("[Snapzivex] Extension icon clicked");
    if (activeAnalysis || !Number.isInteger(tab.id)) {
        return;
    }
    const controller = new AbortController();
    activeAnalysis = { tab, controller };
    runAnalysis(tab, controller.signal).catch(() => {
        if (!controller.signal.aborted) {
            return setToolbarStatus(tab.id, "!", "Snapzivex could not save or display this result. Reload the extension and try again.");
        }
    }).finally(() => {
        activeAnalysis = undefined;
    });
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message?.action !== TAKE_RESULTS) return false;
    takeResults(message, sender).then(
        content => sendResponse({ content }),
        () => sendResponse({ error: true })
    );
    return true;
});

chrome.alarms.onAlarm.addListener(expirePendingResults);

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

chrome.storage.session.onChanged.addListener(changes => {
    const change = changes[AUTH_CONFIG.STORAGE_KEY];
    if (!change?.oldValue || change.oldValue === change.newValue) return;
    activeAnalysis?.controller.abort();
    discardResults().catch(() => {});
});
