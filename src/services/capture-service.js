import {
    CAPTURE_CONFIG
} from "../config/capture-config.js";

export class ScreenshotCaptureError extends Error {
    constructor(message, code = "capture") {
        super(message);
        this.code = code;
    }
}

export async function captureVisibleTab(windowId) {
    if (!Number.isInteger(windowId)) {
        throw new ScreenshotCaptureError("Open the practice page in a Chrome window and try again.");
    }

    let screenshot;
    try {
        screenshot = await chrome.tabs.captureVisibleTab(windowId, {
            format: CAPTURE_CONFIG.FORMAT,
            quality: CAPTURE_CONFIG.QUALITY
        });
    } catch {
        throw new ScreenshotCaptureError("Chrome could not capture the tab. Keep the practice page visible and try again.");
    }
    const prefix = `data:image/${CAPTURE_CONFIG.FORMAT};base64,`;
    if (typeof screenshot !== "string" || !screenshot.startsWith(prefix) || screenshot.length === prefix.length) {
        throw new ScreenshotCaptureError("Chrome returned an empty or unsupported screenshot. Try again on an HTML practice page.", "image");
    }
    if (screenshot.length > CAPTURE_CONFIG.MAX_DATA_URL_LENGTH) {
        throw new ScreenshotCaptureError("The screenshot is too large. Make the browser window smaller and try again.", "imageSize");
    }
    return screenshot;
}
