import { API_CONFIG } from "../config/api-config.js";

export async function apiRequest(endpoint, options = {}) {
    const controller = new AbortController();

    const timeout = setTimeout(
        () => controller.abort(),
        API_CONFIG.REQUEST_TIMEOUT
    );

    try {
        const response = await fetch(
            `${API_CONFIG.BASE_URL}${endpoint}`,
            {
                ...options,

                headers: {
                    "Content-Type": "application/json",
                    ...options.headers
                },

                signal: controller.signal
            }
        );

        if (!response.ok) {
            throw new Error(
                `API request failed: ${response.status}`
            );
        }

        return await response.json();

    } catch (error) {
        if (error.name === "AbortError") {
            throw new Error("API request timed out.");
        }

        throw error;

    } finally {
        clearTimeout(timeout);
    }
}