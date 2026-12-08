import { APP_CONFIG } from "../config/app-config.js";
import { getResultsPath, TAKE_RESULTS } from "./result-service.js";

const storageKey = "pendingAnalysisResults";
const expiryAlarm = "expireAnalysisResults";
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
    return Promise.allSettled([
        chrome.action.setBadgeText({ tabId, text }),
        chrome.action.setTitle({ tabId, title })
    ]);
}

async function resetPopup(tabId, id) {
    const path = getResultsPath(id, tabId);
    try {
        const registered = await chrome.action.getPopup({ tabId });
        if (registered === path || registered === chrome.runtime.getURL(path)) {
            await chrome.action.setPopup({ tabId, popup: "" });
        }
    } catch {
        // Chrome removes tab-specific action settings when a tab closes.
    }
}

async function discard(pending) {
    await chrome.storage.session.remove(storageKey);
    await resetPopup(pending.tabId, pending.id);
    await Promise.allSettled([
        chrome.alarms.clear(expiryAlarm),
        setToolbarStatus(pending.tabId, "", "Snapzivex")
    ]);
}

export function discardResults(tabId) {
    return updatePending(pending => {
        if (pending && (tabId === undefined || pending.tabId === tabId)) return discard(pending);
    });
}

function sourceFromPopup(sender) {
    if (sender?.id !== chrome.runtime.id || !sender.url) return;
    const url = new URL(sender.url);
    const id = url.searchParams.get("results");
    const tabId = Number(url.searchParams.get("tab"));
    if (id && Number.isInteger(tabId) && tabId > 0 &&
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
        if (pending?.id !== source.id || pending.tabId !== source.tabId) return;
        const unexpired = pending.expiresAt > Date.now();
        await discard(pending);
        if (unexpired) return pending.results;
    });
}

async function registerPopup(tabId, id) {
    try {
        await chrome.action.setPopup({ tabId, popup: getResultsPath(id, tabId) });
    } catch {
        await setToolbarStatus(tabId, "!", "Snapzivex could not attach results. Click to retry.");
        return false;
    }
    await setToolbarStatus(tabId, "OK", "Snapzivex results ready. Click to open.");
    return true;
}

async function tryOpenPopup(tab, signal) {
    try {
        const [active] = await chrome.tabs.query({ active: true, windowId: tab.windowId });
        if (!signal?.aborted && active?.id === tab.id && active.url === tab.url) {
            await chrome.action.openPopup({ windowId: tab.windowId });
        }
    } catch {
        console.debug("[Snapzivex] Automatic popup unavailable. Toolbar fallback ready.");
    }
}

export async function retryPendingPopup(tab) {
    const registered = await updatePending(async pending => {
        if (pending?.tabId !== tab.id) return null;
        if (pending.expiresAt <= Date.now()) {
            await discard(pending);
            return null;
        }
        return registerPopup(tab.id, pending.id);
    });
    if (registered) await tryOpenPopup(tab);
    return registered !== null;
}

export async function openResultsPopup(tab, results, signal) {
    const registered = await updatePending(async pending => {
        if (signal.aborted) return false;
        if (pending) await discard(pending);
        if (signal.aborted) return false;

        const record = {
            id: crypto.randomUUID(), tabId: tab.id, results,
            expiresAt: Date.now() + APP_CONFIG.RESULT_FALLBACK_TIMEOUT
        };
        await chrome.alarms.create(expiryAlarm, { when: record.expiresAt });
        if (signal.aborted) return false;
        await chrome.storage.session.set({ [storageKey]: record });
        console.debug("[Snapzivex] Results saved");
        if (signal.aborted) {
            await discard(record);
            return false;
        }
        return registerPopup(tab.id, record.id);
    });
    if (registered && !signal.aborted) await tryOpenPopup(tab, signal);
}
