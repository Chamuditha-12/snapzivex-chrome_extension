import { API_CONFIG } from "../config/api-config.js";
import { AUTH_CONFIG } from "../config/auth-config.js";
import { getAccessToken } from "./auth-service.js";

export class BackendAuthenticationError extends Error {
    constructor() {
        super("Backend authentication required.");
    }
}

export async function apiRequest(endpoint, { signal: callerSignal, ...options } = {}) {
    const deadline = AbortSignal.timeout(API_CONFIG.REQUEST_TIMEOUT);
    const signal = callerSignal ? AbortSignal.any([callerSignal, deadline]) : deadline;

    try {
        const token = await getAccessToken();
        signal.throwIfAborted();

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
                redirect: "error",
                signal
            }
        );

        if (response.status === 401) {
            throw new BackendAuthenticationError();
        }

        if (!response.ok) {
            throw new Error(
                `API request failed: ${response.status}`
            );
        }

        return await response.json();

    } catch (error) {
        if (signal.aborted && signal.reason?.name === "TimeoutError") {
            throw new Error("API request timed out.");
        }

        throw error;

    }
}
