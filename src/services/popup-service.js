import { APP_CONFIG } from "../config/app-config.js";
import { RESPONSE_STATES } from "../config/response-states.js";
import { getResultsPath, TAKE_RESULTS } from "./result-service.js";
import { isDiagnosticId, recordStage } from "../utils/diagnostics.js";

const storageKey = "pendingAnalysisResults";
const expiryAlarm = "expireAnalysisResults";
const badgeColors = { "!": "#a9271e", OK: "#28624c" };
let pendingChanges = Promise.resolve();

function updatePending(change) {
    const operation = pendingChanges.then(async () => {
        const stored = await chrome.storage.session.get(storageKey);
        return change(stored[storageKey]);
    });
    pendingChanges = operation.catch(() => {});
    return operation;
}

export function setToolbarStatus(tabId, text, title) {
    const color = badgeColors[text];
    return Promise.allSettled([
        chrome.action.setBadgeText({ tabId, text }),
        chrome.action.setTitle({ tabId, title }),
        ...(color ? [chrome.action.setBadgeBackgroundColor({ tabId, color })] : [])
    ]);
}

async function resetPopup(tabId, id) {
    const path = getResultsPath(id, tabId);
    try {
        const registered = await chrome.action.getPopup({ tabId });
        if (registered === path || registered === chrome.runtime.getURL(path)) {
            await chrome.action.setPopup({ tabId, popup: "" });
            return true;
        }
    } catch {
        // Chrome removes tab-specific action settings when a tab closes.
    }
    return false;
}

async function discard(pending) {
    await resetPopup(pending.tabId, pending.id);
    await chrome.storage.session.remove(storageKey);
    await Promise.allSettled([
        chrome.alarms.clear(expiryAlarm),
        setToolbarStatus(pending.tabId, "", "Snapzivex")
    ]);
}

export function discardResults(tabId) {
    return updatePending(pending => {
        if (pending && (tabId === undefined || pending.tabId === tabId)) return discard(pending);
        if (tabId !== undefined) return setToolbarStatus(tabId, "", "Snapzivex");
    });
}

function sourceFromPopup(sender) {
    if (sender?.id !== chrome.runtime.id || !sender.url) return;
    const url = new URL(sender.url);
    const id = url.searchParams.get("results");
    const tabId = Number(url.searchParams.get("tab"));
    if (isDiagnosticId(id) && Number.isInteger(tabId) && tabId > 0 &&
        url.href === chrome.runtime.getURL(getResultsPath(id, tabId))) {
        return { id, tabId };
    }
}

export function expirePendingResults(alarm) {
    if (alarm.name !== expiryAlarm) return;
    updatePending(pending => {
        if (pending && pending.expiresAt <= Date.now()) return discard(pending);
    }).catch(() => {});
}

export async function takeResults(message, sender) {
    if (message?.action !== TAKE_RESULTS) return;
    const source = sourceFromPopup(sender);
    if (!source || message.id !== source.id) return;
    return updatePending(async pending => {
        if (pending?.id !== source.id || pending.tabId !== source.tabId) {
            if (await resetPopup(source.tabId, source.id)) {
                await setToolbarStatus(source.tabId, "", "Snapzivex");
            }
            return;
        }
        const unexpired = pending.expiresAt > Date.now();
        await discard(pending);
        if (unexpired) return { ...(pending.content ?? { results: pending.results }), savedAt: pending.savedAt };
    });
}

async function registerPopup({ tabId, id, content, results, savedAt }) {
    const noAnswer = (content?.results ?? results)?.every(result => result.state !== RESPONSE_STATES.SUCCESS);
    const failure = content?.notice ?? (noAnswer ? "Analysis returned no AI answers." : undefined);
    try {
        await chrome.action.setPopup({ tabId, popup: getResultsPath(id, tabId) });
    } catch {
        recordStage(id, "POPUP_OPENED", savedAt, { code: "popupRegistration" });
        const title = failure ?? "Snapzivex could not attach results.";
        await setToolbarStatus(tabId, "!", `${title} Click to try opening the popup again.`);
        return false;
    }
    await setToolbarStatus(tabId, failure ? "!" : "OK",
        failure ? `${failure} Click to open Snapzivex.` :
            content?.screenshot ? "Local screenshot ready. Click to preview." : "Snapzivex results ready. Click to open.");
    return true;
}

async function tryOpenPopup(tab, signal, { id, savedAt }) {
    try {
        const [active] = await chrome.tabs.query({ active: true, windowId: tab.windowId });
        if (!signal?.aborted && active?.id === tab.id && active.url === tab.url) {
            await chrome.action.openPopup({ windowId: tab.windowId });
        } else {
            recordStage(id, "POPUP_OPENED", savedAt, { code: signal?.aborted ? "cancelled" : "popupInactive" });
        }
    } catch {
        recordStage(id, "POPUP_OPENED", savedAt, { code: "popupAutomatic" });
    }
}

export async function retryPendingPopup(tab, signal) {
    const attempt = await updatePending(async pending => {
        if (pending?.tabId !== tab.id || signal.aborted) return null;
        if (pending.expiresAt <= Date.now()) {
            await discard(pending);
            return null;
        }
        return { pending, registered: await registerPopup(pending) };
    });
    if (attempt?.registered) await tryOpenPopup(tab, signal, attempt.pending);
    return attempt !== null;
}

export async function openResultsPopup(tab, content, signal, requestId) {
    const startedAt = Date.now();
    const record = await updatePending(async pending => {
        if (signal.aborted) return false;
        if (pending) await discard(pending);
        if (signal.aborted) return false;

        const record = {
            id: requestId, tabId: tab.id, content, savedAt: Date.now(),
            expiresAt: Date.now() + APP_CONFIG.RESULT_FALLBACK_TIMEOUT
        };
        await chrome.alarms.create(expiryAlarm, { when: record.expiresAt });
        try {
            if (!signal.aborted) await chrome.storage.session.set({ [storageKey]: record });
        } catch (error) {
            await chrome.alarms.clear(expiryAlarm).catch(() => {});
            throw error;
        }
        if (signal.aborted) {
            await discard(record);
            return false;
        }
        recordStage(requestId, "RESULTS_SAVED", startedAt);
        return await registerPopup(record) ? record : null;
    }).catch(error => {
        recordStage(requestId, "RESULTS_SAVED", startedAt, { code: "storage" });
        throw error;
    });
    if (record && !signal.aborted) await tryOpenPopup(tab, signal, record);
}
