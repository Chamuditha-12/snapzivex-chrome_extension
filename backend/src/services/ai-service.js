import {
    AI_PROVIDERS
} from "../providers/provider-registry.js";
import { logDevelopmentEvent } from "./development-log.js";

const providerErrors = {
    400: "The provider rejected the request. Check the model and image settings.",
    401: "The provider rejected the API key. Check the backend configuration.",
    402: "The provider requires available API credit.",
    403: "The provider denied access. Check the API key and model permissions.",
    404: "The configured model is unavailable. Check its ID and your access.",
    429: "The provider reached a rate or usage limit. Try again later."
};

const providerFailureCodes = {
    401: "providerAuth",
    402: "providerCredit",
    403: "providerAuth",
    404: "providerModel",
    429: "providerRate"
};

async function executeProvider(provider, text, image, signal, requestId) {
    const stage = provider.id === "claude" ? "CLAUDE_ANALYSIS_COMPLETED" : "DEEPSEEK_ANALYSIS_COMPLETED";
    const mode = provider.mockMode ? "mock" : "live";
    const startedAt = Date.now();
    if (image && !provider.supportsImages) {
        logDevelopmentEvent(requestId, stage, startedAt, { code: "providerModel", mode });
        return {
            modelId: provider.id,
            state: "skipped",
            message: "Set a supported screenshot model in the backend configuration."
        };
    }

    try {
        const message = await provider.analyze(text, image, signal);
        logDevelopmentEvent(requestId, stage, startedAt, { mode });

        return {
            modelId: provider.id,
            state: "success",
            mode,
            message
        };

    } catch (error) {
        const status = error?.status;
        const errorType = error?.constructor?.name;
        const connectionFailed = errorType === "APIConnectionError";
        const timedOut = status === 408 || status === 504 || signal?.reason?.name === "TimeoutError" ||
            errorType === "APIConnectionTimeoutError" || error?.name === "APIConnectionTimeoutError";
        let message = Object.hasOwn(providerErrors, status)
            ? providerErrors[status]
            : "Unable to retrieve an AI response.";
        let code = providerFailureCodes[status] ?? "providerRequest";
        if (timedOut) {
            message = "The provider timed out. Try again.";
            code = "providerTimeout";
        } else if (connectionFailed) {
            message = "The backend could not reach this AI provider. Check the backend network connection and try again.";
            code = "providerConnection";
        } else if (status === 400 && /credit balance is too low/i.test(error.message)) {
            message = providerErrors[402];
            code = "providerCredit";
        } else if (error?.cause === "missingProviderKey") {
            message = `Set the ${provider.name} API key in backend/.env or enable mock mode for this provider.`;
            code = "providerAuth";
        }
        if (signal?.reason?.name === "AbortError") code = "cancelled";
        logDevelopmentEvent(requestId, stage, startedAt, { code, httpStatus: status, mode });
        const suffix = Number.isInteger(status) && status >= 400 && status <= 599
            ? ` (HTTP ${status})`
            : timedOut ? " (timeout)" : connectionFailed ? " (connection failed)" : "";
        if (signal?.reason?.name !== "AbortError") {
            console.error(`${provider.name} request failed${suffix}.`);
        }

        return {
            modelId: provider.id,
            state: "error",
            message
        };
    }
}

export async function analyzeInput(text, image = null, signal, requestId = crypto.randomUUID()) {
    return Promise.all(
        AI_PROVIDERS.map(
            provider => executeProvider(provider, text, image, signal, requestId)
        )
    );
}
