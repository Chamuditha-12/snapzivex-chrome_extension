import {
    AI_MODELS
} from "../config/ai-models.js";

import {
    APP_CONFIG
} from "../config/app-config.js";

import {
    RESPONSE_STATES
} from "../config/response-states.js";

export async function analyzeScreenshot(screenshot) {
    if (!screenshot?.startsWith("data:image/")) {
        throw new Error("Invalid screenshot data.");
    }

    await new Promise((resolve) => {
        setTimeout(
            resolve,
            APP_CONFIG.MOCK_PROCESSING_DELAY
        );
    });

    return AI_MODELS.map((model) => ({
        modelId: model.id,
        state: RESPONSE_STATES.SUCCESS,
        message: "Screenshot received successfully. AI integration pending."
    }));
}