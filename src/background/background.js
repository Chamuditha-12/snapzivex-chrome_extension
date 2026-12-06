import {
    AI_MODELS
} from "../config/ai-models.js";

import {
    RESPONSE_STATES
} from "../config/response-states.js";

import {
    saveResults,
    clearResults
} from "../services/result-service.js";

import {
    hasSharingConsent
} from "../services/consent-service.js";

import {
    runAnalysis
} from "../services/analysis-service.js";

import {
    openResultsPopup
} from "../services/popup-service.js";

let isProcessing = false;

async function handleExtensionClick(tab) {
    if (isProcessing) {
        return;
    }

    isProcessing = true;

    try {
        const authorized = await hasSharingConsent();

        if (!authorized) {
            await chrome.runtime.openOptionsPage();
            return;
        }

        await clearResults();

        const results = await runAnalysis(
            tab.windowId
        );

        await saveResults(results);

        await openResultsPopup(tab.windowId);

    } catch (error) {
        console.error(
            "Snapzivex analysis failed:",
            error
        );

        const errorResults = AI_MODELS.map(
            (model) => ({
                modelId: model.id,
                state: RESPONSE_STATES.ERROR,
                message: "Unable to complete analysis."
            })
        );

        await saveResults(errorResults);

        try {
            await openResultsPopup(tab.windowId);
        } catch (popupError) {
            console.error(popupError);
        }

    } finally {
        isProcessing = false;
    }
}

chrome.action.onClicked.addListener(
    handleExtensionClick
);