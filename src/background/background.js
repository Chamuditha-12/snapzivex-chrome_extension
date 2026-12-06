import {
    APP_CONFIG
} from "../config/app-config.js";

import {
    saveResults,
    clearResults
} from "../services/result-service.js";

import {
    RESPONSE_STATES
} from "../config/response-states.js";

let isProcessing = false;

async function simulateAnalysis() {
    await new Promise((resolve) => {
        setTimeout(
            resolve,
            APP_CONFIG.MOCK_PROCESSING_DELAY
        );
    });

    return [
        {
            modelId: "chatgpt",
            state: RESPONSE_STATES.SUCCESS,
            message: "Sample visual analysis completed."
        },
        {
            modelId: "deepseek",
            state: RESPONSE_STATES.SUCCESS,
            message: "Sample response generated successfully."
        }
    ];
}

async function openResultsPopup(windowId) {
    await chrome.action.setPopup({
        popup: APP_CONFIG.POPUP_PATH
    });

    try {
        await chrome.action.openPopup({
            windowId
        });
    } finally {
        await chrome.action.setPopup({
            popup: ""
        });
    }
}

async function handleExtensionClick(tab) {
    if (isProcessing) {
        return;
    }

    isProcessing = true;

    try {
        await clearResults();

        const results = await simulateAnalysis();

        await saveResults(results);

        await openResultsPopup(tab.windowId);

    } catch (error) {
        console.error(
            "Snapzivex processing failed:",
            error
        );

    } finally {
        isProcessing = false;
    }
}

chrome.action.onClicked.addListener(
    handleExtensionClick
);