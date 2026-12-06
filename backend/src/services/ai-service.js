import {
    AI_PROVIDERS
} from "../providers/provider-registry.js";

async function executeProvider(provider, text) {
    try {
        const message = await provider.analyze(text);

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
        console.error(`${provider.name} request failed${suffix}.`);

        return {
            modelId: provider.id,
            state: "error",
            message: "Unable to retrieve an AI response."
        };
    }
}

export async function analyzeText(text) {
    return Promise.all(
        AI_PROVIDERS.map(
            provider => executeProvider(provider, text)
        )
    );
}
