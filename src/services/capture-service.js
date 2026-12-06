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

        if (!screenshot) {
            throw new Error("Screenshot is empty.");
        }

        return screenshot;

    } catch (error) {
        throw new Error(
            `Screenshot capture failed: ${error.message}`
        );
    }
}