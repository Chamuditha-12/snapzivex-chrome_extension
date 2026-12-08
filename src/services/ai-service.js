import { API_CONFIG } from "../config/api-config.js";

import { AI_MODELS } from "../config/ai-models.js";
import { RESPONSE_STATES } from "../config/response-states.js";
import { apiRequest, BackendRequestError } from "./api-client.js";

const resultStates = [RESPONSE_STATES.SUCCESS, RESPONSE_STATES.ERROR, RESPONSE_STATES.SKIPPED];

export async function checkBackendHealth(accessToken) {
    return apiRequest(API_CONFIG.ENDPOINTS.HEALTH, { accessToken });
}

export async function analyzeScreenshot(screenshot, signal) {
    signal.throwIfAborted();
    const response = await apiRequest(
        API_CONFIG.ENDPOINTS.ANALYZE,
        {
            method: "POST",

            body: JSON.stringify({ screenshot }),
            signal
        }
    );

    const results = response?.results;
    if (!Array.isArray(results) || results.length !== AI_MODELS.length ||
        !AI_MODELS.every(({ id }) => results.some(item => item?.modelId === id &&
            resultStates.includes(item.state) && typeof item.message === "string"))) {
        throw new BackendRequestError("The backend returned incomplete or invalid provider results.");
    }

    return results;
}
