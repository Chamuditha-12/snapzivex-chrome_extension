import { APP_CONFIG } from "../config/app-config.js";
import { getResultsPath, RESULTS_POPUP_PORT, TAKE_RESULTS } from "./result-service.js";

let delivery;

export function trackResultsPopup(port) {
    if (port.name !== RESULTS_POPUP_PORT || port.sender?.id !== chrome.runtime.id || !port.sender.url) return;
    const url = new URL(port.sender.url);
    const id = url.searchParams.get("results");
    const tabId = Number(url.searchParams.get("tab"));
    if (!id || !Number.isInteger(tabId) || tabId < 1) return;
    const popup = getResultsPath(id, tabId);
    if (url.href !== chrome.runtime.getURL(popup)) return;
    port.onDisconnect.addListener(async () => {
        if (delivery?.id === id && delivery.results) return;
        try {
            const registered = await chrome.action.getPopup({ tabId });
            if (registered === popup || registered === url.href) {
                await chrome.action.setPopup({ tabId, popup: "" });
            }
        } catch {
            // The source tab may have closed.
        }
    });
}

export function takeResults(message, sender) {
    if (message?.action !== TAKE_RESULTS || !delivery?.results ||
        message.id !== delivery.id || sender.id !== chrome.runtime.id ||
        sender.url !== delivery.url || delivery.signal.aborted) {
        return;
    }
    const { results } = delivery;
    delivery.results = undefined;
    delivery.received();
    return results;
}

function waitForDelivery(receipt, milliseconds, signal) {
    const stop = AbortSignal.any([AbortSignal.timeout(milliseconds), signal]);
    if (stop.aborted) return Promise.resolve(false);
    return new Promise(resolve => {
        const expire = () => resolve(false);
        stop.addEventListener("abort", expire, { once: true });
        receipt.then(() => {
            stop.removeEventListener("abort", expire);
            resolve(true);
        });
    });
}

export async function openResultsPopup(tab, results, signal) {
    if (signal.aborted) return;
    const tabId = tab.id;
    const id = crypto.randomUUID();
    const path = getResultsPath(id, tabId);
    const receipt = Promise.withResolvers();
    delivery = { id, results, signal, url: chrome.runtime.getURL(path), received: receipt.resolve };
    try {
        await chrome.action.setPopup({ tabId, popup: path });
        if (signal.aborted) return;
        try {
            await chrome.action.openPopup({ windowId: tab.windowId });
            if (await waitForDelivery(receipt.promise, APP_CONFIG.RESULT_DELIVERY_TIMEOUT, signal)) return;
        } catch {
            // If Chrome refuses the automatic popup, leave it on the original toolbar button briefly.
        }
        if (!signal.aborted && delivery.results) {
            await Promise.allSettled([
                chrome.action.setBadgeText({ tabId, text: "OK" }),
                chrome.action.setTitle({ tabId, title: "Snapzivex results ready. Click to open." })
            ]);
            await waitForDelivery(receipt.promise, APP_CONFIG.RESULT_FALLBACK_TIMEOUT, signal);
        }
    } finally {
        const wasClaimed = !delivery.results;
        delivery = undefined;
        await Promise.allSettled([
            ...(wasClaimed ? [] : [chrome.action.setPopup({ tabId, popup: "" })]),
            chrome.action.setBadgeText({ tabId, text: "" }),
            chrome.action.setTitle({ tabId, title: "Snapzivex" })
        ]);
    }
}
