import { API_CONFIG } from "../config/api-config.js";
import { AUTH_CONFIG } from "../config/auth-config.js";
import { getAccessToken } from "./auth-service.js";

export async function apiRequest(endpoint, options = {}) {
    const controller = new AbortController();

    const timeout = setTimeout(
        () => controller.abort(),
        API_CONFIG.REQUEST_TIMEOUT
    );

    try {
        const token = await getAccessToken();

        const headers = {
            "Content-Type": "application/json",
            ...options.headers
        };

        if (token) {
            headers[AUTH_CONFIG.HEADER_NAME] = token;
        }

        const response = await fetch(
            `${API_CONFIG.BASE_URL}${endpoint}`,
            {
                ...options,
                headers,
                signal: controller.signal
            }
        );

        if (response.status === 401) {
            throw new Error(
                "Backend authentication required."
            );
        }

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