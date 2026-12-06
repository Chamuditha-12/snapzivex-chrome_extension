import {
    AI_PROVIDERS
} from "../providers/provider-registry.js";

async function executeProvider(provider, text, image, signal) {
    if (image && !provider.supportsImages) {
        return {
            modelId: provider.id,
            state: "skipped",
            message: "The configured model does not support screenshot input."
        };
    }

    try {
        const message = await provider.analyze(text, image, signal);

        return {
            modelId: provider.id,
            state: "success",
            message
        };

    } catch (error) {
        const status = error?.status;
        const suffix = Number.isInteger(status) && status >= 400 && status <= 599
            ? ` (HTTP ${status})`
            : "";
        if (signal?.reason?.name !== "AbortError") {
            console.error(`${provider.name} request failed${suffix}.`);
        }

        return {
            modelId: provider.id,
            state: "error",
            message: "Unable to retrieve an AI response."
        };
    }
}

export async function analyzeInput(text, image = null, signal) {
    return Promise.all(
        AI_PROVIDERS.map(
            provider => executeProvider(provider, text, image, signal)
        )
    );
}
