import { API_CONFIG } from "../config/api-config.js";

import { apiRequest } from "./api-client.js";

export async function checkBackendHealth() {
    return apiRequest(API_CONFIG.ENDPOINTS.HEALTH);
}

export async function analyzeText(text) {
    if (typeof text !== "string" || !text.trim()) {
        throw new Error("Invalid analysis input.");
    }

    const response = await apiRequest(
        API_CONFIG.ENDPOINTS.ANALYZE,
        {
            method: "POST",

            body: JSON.stringify({
                text
            })
        }
    );

    if (!Array.isArray(response.results)) {
        throw new Error("Invalid backend response.");
    }

    return response.results;
}