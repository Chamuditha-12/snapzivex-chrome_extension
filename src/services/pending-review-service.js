import { APP_CONFIG } from "../config/app-config.js";

export const REVIEW_ACTIONS = Object.freeze({
    CONFIRM: "confirmScreenshot",
    CANCEL: "cancelScreenshot",
    EXPIRED: "screenshotReviewExpired"
});

const metadataKey = APP_CONFIG.PENDING_REVIEW_STORAGE_KEY;
const imageKey = APP_CONFIG.SCREENSHOT_STORAGE_KEY;
export function getReviewUrl(id) {
    const url = new URL(chrome.runtime.getURL(APP_CONFIG.POPUP_PATH));
    url.searchParams.set("review", id);
    return url.href;
}

export async function getPendingReview() {
    const data = await chrome.storage.session.get(metadataKey);
    return data[metadataKey] ?? null;
}

export async function getReviewScreenshot(id) {
    const data = await chrome.storage.session.get([metadataKey, imageKey]);
    const review = data[metadataKey];
    if (review?.id === id && review.expiresAt > Date.now()) {
        return data[imageKey];
    }
}

export async function savePendingReview(review, screenshot) {
    await chrome.alarms.create(review.id, { when: review.expiresAt });
    await chrome.storage.session.set({ [metadataKey]: review, [imageKey]: screenshot });
}

export async function clearPendingReview(id) {
    await chrome.storage.session.remove([metadataKey, imageKey]);
    await chrome.alarms.clear(id).catch(() => {});
}
