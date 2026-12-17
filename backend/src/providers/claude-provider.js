import Anthropic from "@anthropic-ai/sdk";

import { ANALYSIS_SYSTEM_PROMPT } from "../config/analysis-config.js";
import { ENV } from "../config/env.js";

import {
    generateMockResponse
} from "./mock-provider.js";

let client = null;
const mockMode = ENV.AI_MOCK_MODE || ENV.CLAUDE_MOCK_MODE;
const visionModel = /^claude-(?:opus|sonnet|haiku|fable|mythos)-[45](?:-\d+)*(?:-latest)?$/;

function getClient() {
    if (!ENV.CLAUDE_API_KEY) {
        throw new Error("Claude API key is missing.", { cause: "missingProviderKey" });
    }

    if (!ENV.CLAUDE_MODEL) {
        throw new Error("Claude model is not configured.");
    }

    if (!client) {
        client = new Anthropic({
            apiKey: ENV.CLAUDE_API_KEY,
            baseURL: ENV.CLAUDE_BASE_URL,
            fetchOptions: { redirect: "error" },
            timeout: ENV.REQUEST_TIMEOUT,
            maxRetries: 0,
            logLevel: "off"
        });
    }

    return client;
}

export const claudeProvider = {
    id: "claude",

    name: "Claude",

    mockMode,
    supportsImages: mockMode || visionModel.test(ENV.CLAUDE_MODEL),

    async analyze(text, image, signal) {
        if (mockMode) {
            return generateMockResponse(this.name, signal);
        }

        const content = image ? [
            { type: "text", text },
            {
                type: "image",
                source: { type: "base64", media_type: image.mediaType, data: image.data }
            }
        ] : text;

        const response = await getClient().messages.create({
            model: ENV.CLAUDE_MODEL,

            max_tokens: ENV.MAX_OUTPUT_TOKENS,

            system: ANALYSIS_SYSTEM_PROMPT,

            messages: [
                {
                    role: "user",
                    content
                }
            ]
        }, {
            signal
        });

        const message = response.content
            .filter(block => block.type === "text")
            .map(block => block.text)
            .join("\n")
            .trim();

        if (!message) {
            throw new Error("Empty Claude response.");
        }

        return message;
    }
};
