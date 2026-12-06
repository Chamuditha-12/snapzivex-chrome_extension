import {
    captureVisibleTab
} from "./capture-service.js";

import {
    analyzeScreenshot
} from "./mock-ai-service.js";

import {
    hasSharingConsent
} from "./consent-service.js";

export async function runAnalysis(windowId) {
    const authorized = await hasSharingConsent();

    if (!authorized) {
        throw new Error(
            "Screenshot sharing authorization is required."
        );
    }

    const screenshot = await captureVisibleTab(
        windowId
    );

    return await analyzeScreenshot(screenshot);
}