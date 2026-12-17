import { API_CONFIG } from "../config/api-config.js";
import { AUTH_CONFIG } from "../config/auth-config.js";
import { getAccessToken } from "./auth-service.js";
import { recordStage, REQUEST_ID_HEADER } from "../utils/diagnostics.js";

export class BackendRequestError extends Error {
    constructor(message, status, code) {
        super(message);
        this.status = status;
        this.code = code;
    }
}

const messages = {
    400: "The backend rejected the analysis input.",
    401: "Connect the backend in Snapzivex settings and try again.",
    409: "This analysis request was already received. Click the toolbar to start a fresh request.",
    413: "The screenshot exceeds the backend size limit.",
    415: "The backend rejected the screenshot format.",
    429: "Too many requests. Wait a minute and try again."
};

export async function apiRequest(endpoint, { signal: callerSignal, accessToken, requestId, onStatus, ...options } = {}) {
    const deadline = AbortSignal.timeout(API_CONFIG.REQUEST_TIMEOUT);
    const signal = callerSignal ? AbortSignal.any([callerSignal, deadline]) : deadline;
    const startedAt = Date.now();
    let dispatched = false;

    try {
        const token = accessToken ?? await getAccessToken();
        signal.throwIfAborted();
        if (!token) throw new BackendRequestError(messages[401], 401);

        const headers = {
            "Content-Type": "application/json",
            ...options.headers,
            [AUTH_CONFIG.HEADER_NAME]: token
        };

        if (requestId) headers[REQUEST_ID_HEADER] = requestId;

        const request = fetch(
            `${API_CONFIG.BASE_URL}${endpoint}`,
            {
                ...options,
                headers,
                redirect: "error",
                signal
            }
        );
        dispatched = true;
        recordStage(requestId, "BACKEND_REQUEST_SENT", startedAt);
        const response = await request;
        onStatus?.(response.status);

        if (!response.ok) {
            throw new BackendRequestError(
                messages[response.status] ?? "The backend could not process the request.",
                response.status
            );
        }

        return await response.json();

    } catch (error) {
        if (!dispatched) recordStage(requestId, "BACKEND_REQUEST_SENT", startedAt, {
            code: signal.aborted ? "cancelled" : "backendRequest"
        });
        if (signal.aborted && signal.reason?.name === "TimeoutError") {
            throw new BackendRequestError("The backend request timed out. Try again.", undefined, "backendTimeout");
        }
        if (signal.aborted || error instanceof BackendRequestError) throw error;
        if (error instanceof SyntaxError) throw new BackendRequestError("The backend returned an invalid response.", undefined, "invalidResponse");
        if (error instanceof TypeError) {
            throw new BackendRequestError("Could not reach the local backend. Check that it is running.", undefined, "backendConnection");
        }
        throw error;

    }
}
