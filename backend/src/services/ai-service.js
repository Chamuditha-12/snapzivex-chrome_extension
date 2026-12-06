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
        console.error(
            `${provider.name} request failed:`,
            error.status || error.name
        );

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