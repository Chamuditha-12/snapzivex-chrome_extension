import { AI_MODELS } from "../config/ai-models.js";
import { APP_CONFIG } from "../config/app-config.js";
import { PRIVACY_CONFIG } from "../config/privacy-config.js";
import { RESPONSE_STATES } from "../config/response-states.js";
import { BackendAuthenticationError } from "../services/api-client.js";
import { analyzeScreenshot } from "../services/ai-service.js";
import { captureVisibleTab } from "../services/capture-service.js";
import { hasSharingConsent, isCurrentConsent } from "../services/consent-service.js";
import {
    clearPendingReview,
    getPendingReview,
    getReviewScreenshot,
    getReviewUrl,
    REVIEW_ACTIONS,
    savePendingReview
} from "../services/pending-review-service.js";
import { openResultsPopup, takeResults } from "../services/popup-service.js";

let operationQueue = Promise.resolve();
let isHandlingAction = false;
let activeAnalysis;
// Rehydrate metadata on the first relevant event after the worker wakes.
let pendingReview;

async function readPendingReview() {
    if (pendingReview === undefined) {
        pendingReview = await getPendingReview();
        if (pendingReview && pendingReview.expiresAt <= Date.now()) {
            await expireReview(pendingReview.id);
        }
    }
    return pendingReview;
}

async function discardReview(id) {
    await clearPendingReview(id);
    pendingReview = null;
}

async function expireReview(id) {
    await discardReview(id);
    chrome.runtime.sendMessage({ action: REVIEW_ACTIONS.EXPIRED, id }).catch(() => {});
}

function enqueue(task) {
    const operation = operationQueue.then(task);
    operationQueue = operation.catch(() => {});
    return operation;
}

function runExclusive(task) {
    if (isHandlingAction) {
        return;
    }

    isHandlingAction = true;
    return enqueue(task).finally(() => {
        isHandlingAction = false;
    });
}

function errorResults(message) {
    return AI_MODELS.map(model => ({
        modelId: model.id,
        state: RESPONSE_STATES.ERROR,
        message
    }));
}

async function isStillActive(tab) {
    const [activeTab] = await chrome.tabs.query({ active: true, windowId: tab.windowId });
    return activeTab?.id === tab.id && activeTab.url === tab.url;
}

async function openReview(tab) {
    if (!await hasSharingConsent()) {
        await chrome.runtime.openOptionsPage();
        return;
    }

    const pending = await readPendingReview();
    if (pending) {
        if (pending.expiresAt > Date.now()) {
            try {
                const existing = await chrome.tabs.get(pending.tabId);
                if (existing.url === getReviewUrl(pending.id)) {
                    await chrome.tabs.update(pending.tabId, { active: true });
                    await chrome.windows.update(pending.windowId, { focused: true });
                    return;
                }
            } catch {
                // Discard the pending review if its tab or window disappeared.
            }
        }
        await discardReview(pending.id);
    }

    if (!/^(https?|file):/.test(tab.url ?? "") || !await isStillActive(tab)) {
        throw new Error("The active tab cannot be captured.");
    }

    const screenshot = await captureVisibleTab(tab.windowId);
    if (!await isStillActive(tab) || !await hasSharingConsent()) {
        throw new Error("The tab or sharing permission changed during capture.");
    }

    const reviewTab = await chrome.tabs.create({ windowId: tab.windowId, url: "about:blank" });
    const id = crypto.randomUUID();
    try {
        const review = {
            id,
            tabId: reviewTab.id,
            windowId: tab.windowId,
            expiresAt: Date.now() + APP_CONFIG.REVIEW_TIMEOUT
        };
        await savePendingReview(review, screenshot);
        pendingReview = review;
        await chrome.tabs.update(reviewTab.id, { url: getReviewUrl(id) });
    } catch {
        await Promise.allSettled([
            discardReview(id),
            chrome.tabs.remove(reviewTab.id)
        ]);
        throw new Error("Unable to open screenshot review.");
    }
}

async function resolveReview(message, sender) {
    const review = await readPendingReview();
    if (review?.id !== message.id || review.tabId !== sender.tab?.id) {
        return { status: "expired" };
    }

    if (message.action === REVIEW_ACTIONS.CANCEL) {
        await discardReview(review.id);
        return { status: "cancelled" };
    }

    const controller = new AbortController();
    const { signal } = controller;
    activeAnalysis = { review, controller };
    try {
        const results = await analyzeReview(review, signal);
        if (signal.aborted) {
            return { status: "cancelled" };
        }
        if (!results) {
            return { status: "expired" };
        }
        const delivered = await openResultsPopup(review.windowId, results, review, signal).catch(() => false);
        if (signal.aborted) {
            return { status: "cancelled" };
        }
        return { status: delivered ? "complete" : "error" };
    } finally {
        activeAnalysis = undefined;
    }
}

async function analyzeReview(review, signal) {
    // The review can only be claimed once, even across worker restarts.
    const screenshot = review.expiresAt > Date.now() && await getReviewScreenshot(review.id);
    await discardReview(review.id);
    if (!screenshot || !await hasSharingConsent() || review.expiresAt <= Date.now()) {
        return;
    }
    try {
        return await analyzeScreenshot(screenshot, signal);
    } catch (error) {
        if (signal.aborted) {
            return;
        }
        const message = error instanceof BackendAuthenticationError
            ? "Connect the backend in Snapzivex settings and try again."
            : "Unable to complete analysis.";
        return errorResults(message);
    }
}

function discardMatchingReview(matches, force = false) {
    if (!force && pendingReview !== undefined && (!pendingReview || !matches(pendingReview))) {
        return Promise.resolve();
    }
    return enqueue(async () => {
        const pending = await readPendingReview();
        if (pending && matches(pending)) {
            await expireReview(pending.id);
        }
    });
}

chrome.action.onClicked.addListener(tab => {
    const capture = runExclusive(async () => {
        try {
            await openReview(tab);
        } catch {
            const results = errorResults("Unable to capture this tab. Return to a web page and try again.");
            await openResultsPopup(tab.windowId, results);
        }
    });
    capture?.catch(() => {});
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    const results = takeResults(message, sender);
    if (results) {
        sendResponse({ results });
        return false;
    }
    const reviewAction = message?.action === REVIEW_ACTIONS.CONFIRM ||
        message?.action === REVIEW_ACTIONS.CANCEL;
    if (!reviewAction || typeof message.id !== "string" ||
        sender.id !== chrome.runtime.id || sender.url !== getReviewUrl(message.id)) {
        return false;
    }

    if (message.action === REVIEW_ACTIONS.CANCEL && activeAnalysis?.review.id === message.id &&
        activeAnalysis.review.tabId === sender.tab?.id) {
        activeAnalysis.controller.abort();
        sendResponse({ status: "cancelled" });
        return false;
    }

    const task = runExclusive(() => resolveReview(message, sender));
    if (!task) {
        sendResponse({ status: "busy" });
        return false;
    }

    task.then(sendResponse, () => sendResponse({ status: "error" }));
    return true;
});

chrome.tabs.onRemoved.addListener(tabId => {
    discardMatchingReview(pending => pending.tabId === tabId).catch(() => {});
});

chrome.alarms.onAlarm.addListener(alarm => {
    discardMatchingReview(pending => pending.id === alarm.name).catch(() => {});
});

chrome.storage.local.onChanged.addListener(changes => {
    const change = changes[PRIVACY_CONFIG.CONSENT_STORAGE_KEY];
    if (change && !isCurrentConsent(change.newValue)) {
        activeAnalysis?.controller.abort();
        discardMatchingReview(() => true, isHandlingAction).catch(() => {});
    }
});
