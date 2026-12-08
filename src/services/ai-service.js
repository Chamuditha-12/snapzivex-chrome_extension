import { API_CONFIG } from "../config/api-config.js";

import { AI_MODELS } from "../config/ai-models.js";
import { RESPONSE_STATES } from "../config/response-states.js";
import { apiRequest, BackendRequestError } from "./api-client.js";
import { recordStage } from "../utils/diagnostics.js";

const resultStates = [RESPONSE_STATES.SUCCESS, RESPONSE_STATES.ERROR, RESPONSE_STATES.SKIPPED];

export async function checkBackendHealth(accessToken) {
    return apiRequest(API_CONFIG.ENDPOINTS.HEALTH, { accessToken });
}

export async function analyzeScreenshot(screenshot, signal, requestId) {
    const startedAt = Date.now();
    let httpStatus;
    let response;
    try {
        response = await apiRequest(API_CONFIG.ENDPOINTS.ANALYZE, {
            method: "POST",
            body: JSON.stringify({ screenshot }),
            signal,
            requestId,
            onStatus: status => { httpStatus = status; }
        });
    } catch (error) {
        recordStage(requestId, "AI_RESPONSES_RECEIVED", startedAt, {
            code: signal.aborted ? "cancelled" : error?.code ?? "backendResponse", httpStatus
        });
        throw error;
    }

    const results = response?.results;
    if (!Array.isArray(results) || results.length !== AI_MODELS.length ||
        !AI_MODELS.every(({ id }) => results.some(item => item?.modelId === id &&
            resultStates.includes(item.state) && typeof item.message === "string" &&
            (item.mode === undefined || item.mode === "mock" || item.mode === "live")))) {
        recordStage(requestId, "AI_RESPONSES_RECEIVED", startedAt, { code: "invalidResponse", httpStatus });
        throw new BackendRequestError("The backend returned incomplete or invalid provider results.");
    }

    recordStage(requestId, "AI_RESPONSES_RECEIVED", startedAt, {
        code: results.some(result => result.state === RESPONSE_STATES.SUCCESS) ? undefined : "providerResults",
        httpStatus
    });
    return results;
}
