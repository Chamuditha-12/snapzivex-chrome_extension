import OpenAI from "openai";

import { ANALYSIS_SYSTEM_PROMPT } from "../config/analysis-config.js";
import { ENV } from "../config/env.js";

import {
    generateMockResponse
} from "./mock-provider.js";

let client = null;
const mockMode = ENV.AI_MOCK_MODE || ENV.DEEPSEEK_MOCK_MODE;
const visionModels = new Set([
    "deepseek-flash",
    "deepseek-v4-flash",
    "deepseek-v4-flash-vision-exp"
]);

function getClient() {
    if (!ENV.DEEPSEEK_API_KEY) {
        throw new Error("DeepSeek API key is missing.", { cause: "missingProviderKey" });
    }

    if (!client) {
        client = new OpenAI({
            apiKey: ENV.DEEPSEEK_API_KEY,
            baseURL: ENV.DEEPSEEK_BASE_URL,
            fetchOptions: { redirect: "error" },
            timeout: ENV.REQUEST_TIMEOUT,
            maxRetries: 0,
            logLevel: "off"
        });
    }

    return client;
}

export const deepseekProvider = {
    id: "deepseek",

    name: "DeepSeek",

    mockMode,
    supportsImages: visionModels.has(ENV.DEEPSEEK_MODEL),

    async analyze(text, image, signal) {
        if (mockMode) {
            return generateMockResponse(this.name, signal);
        }

        const messageContent = image ? [
            { type: "text", text },
            { type: "image_url", image_url: { url: image.dataUrl } }
        ] : text;

        const response = await getClient().chat.completions.create({
            model: ENV.DEEPSEEK_MODEL,
            messages: [
                { role: "system", content: ANALYSIS_SYSTEM_PROMPT },
                { role: "user", content: messageContent }
            ],
            max_tokens: ENV.DEEPSEEK_MAX_OUTPUT_TOKENS,
            thinking: { type: ENV.DEEPSEEK_THINKING },
            ...(ENV.DEEPSEEK_THINKING === "enabled" && {
                reasoning_effort: ENV.DEEPSEEK_REASONING_EFFORT
            }),
            stream: false
        }, {
            signal
        });

        const content = response?.choices?.[0]?.message?.content;
        const message = typeof content === "string" ? content.trim() : "";
        if (!message) {
            throw new Error("Empty DeepSeek response.");
        }

        return message;
    }
};
