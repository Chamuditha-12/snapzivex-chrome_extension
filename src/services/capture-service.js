import {
    CAPTURE_CONFIG
} from "../config/capture-config.js";

export async function captureVisibleTab(windowId) {
    if (!Number.isInteger(windowId)) {
        throw new Error("Invalid browser window.");
    }

    try {
        const screenshot =
            await chrome.tabs.captureVisibleTab(
                windowId,
                {
                    format: CAPTURE_CONFIG.FORMAT,
                    quality: CAPTURE_CONFIG.QUALITY
                }
            );

        if (!screenshot || screenshot.length > CAPTURE_CONFIG.MAX_DATA_URL_LENGTH) {
            throw new Error("Screenshot is empty or too large.");
        }

        return screenshot;

    } catch {
        throw new Error("Screenshot capture failed.");
    }
}
