import OpenAI from "openai";

import {
    ENV
} from "../config/env.js";

export const openAIProvider = {
    id: "chatgpt",

    name: "ChatGPT",

    async analyze(text) {
        if (!ENV.OPENAI_API_KEY) {
            throw new Error("OpenAI API key is missing.");
        }

        const client = new OpenAI({
            apiKey: ENV.OPENAI_API_KEY,
            timeout: ENV.REQUEST_TIMEOUT,
            maxRetries: 0
        });

        const response = await client.responses.create({
            model: ENV.OPENAI_MODEL,

            instructions:
                "Provide clear and concise explanations for learning and research.",

            input: text,

            max_output_tokens: ENV.MAX_OUTPUT_TOKENS,

            store: false
        });

        if (!response.output_text?.trim()) {
            throw new Error("Empty AI response.");
        }

        return response.output_text;
    }
};