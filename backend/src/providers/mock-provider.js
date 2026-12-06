export async function generateMockResponse(providerName) {
    await new Promise(resolve => setTimeout(resolve, 1000));

    return `${providerName} provider is connected. Mock mode is active.`;
}