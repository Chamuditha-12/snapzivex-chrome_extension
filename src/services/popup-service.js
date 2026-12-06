import { APP_CONFIG } from "../config/app-config.js";
import { getReviewUrl } from "./pending-review-service.js";
import { getResultsPath, TAKE_RESULTS } from "./result-service.js";

let delivery;

export function takeResults(message, sender) {
    if (message?.action !== TAKE_RESULTS || !delivery?.results ||
        delivery.id !== message.id || sender.id !== chrome.runtime.id ||
        ![getResultsPath(delivery.id), getResultsPath(delivery.id, true)].some(
            path => sender.url === chrome.runtime.getURL(path)
        ) || delivery.signal?.aborted) {
        return;
    }
    const results = delivery.results;
    delivery.results = undefined;
    delivery.received();
    return results;
}

function waitForDelivery(receipt, signal) {
    const deadline = AbortSignal.timeout(APP_CONFIG.RESULT_DELIVERY_TIMEOUT);
    const stop = signal ? AbortSignal.any([deadline, signal]) : deadline;
    return new Promise(resolve => {
        const expired = () => resolve(false);
        if (stop.aborted) {
            expired();
            return;
        }
        stop.addEventListener("abort", expired, { once: true });
        receipt.then(() => {
            stop.removeEventListener("abort", expired);
            resolve(true);
        });
    });
}

async function openResultsTab(id, review) {
    const url = chrome.runtime.getURL(getResultsPath(id, true));
    if (review) {
        try {
            const tab = await chrome.tabs.get(review.tabId);
            if (tab.url === getReviewUrl(review.id)) {
                await chrome.tabs.update(review.tabId, { url, active: true });
                return;
            }
        } catch {
            // The review tab may have closed during analysis.
        }
    }
    await chrome.tabs.create({ url, active: true });
}

export async function openResultsPopup(windowId, results, review, signal) {
    if (signal?.aborted) {
        return;
    }
    const id = crypto.randomUUID();
    const receipt = Promise.withResolvers();
    // Keep results only until one authorized view claims them or delivery expires.
    delivery = { id, results, received: receipt.resolve, signal };
    try {
        try {
            await chrome.action.setPopup({ popup: getResultsPath(id) });
            try {
                await chrome.action.openPopup({ windowId });
                if (await waitForDelivery(receipt.promise, signal)) {
                    return true;
                }
            } finally {
                await chrome.action.setPopup({ popup: "" });
            }
        } catch {
            // Chrome can reject programmatic popup opening.
        }
        if (!signal?.aborted && delivery.results) {
            await openResultsTab(id, review);
            return await waitForDelivery(receipt.promise, signal);
        }
        return !delivery.results;
    } finally {
        delivery = undefined;
    }
}
