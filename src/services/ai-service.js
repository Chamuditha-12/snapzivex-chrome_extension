import { API_CONFIG } from "../config/api-config.js";

import { apiRequest } from "./api-client.js";

export async function checkBackendHealth() {
    return apiRequest(API_CONFIG.ENDPOINTS.HEALTH);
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

    if (!Array.isArray(response.results)) {
        throw new Error("Invalid backend response.");
    }

    return response.results;
}
