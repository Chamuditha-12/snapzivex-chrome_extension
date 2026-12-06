import { setTimeout as delay } from "node:timers/promises";

export async function generateMockResponse(providerName, signal) {
    await delay(1000, undefined, { signal });

    return `${providerName} provider is connected. Mock mode is active.`;
}
