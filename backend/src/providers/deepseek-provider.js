import { ENV } from "../config/env.js";

import {
    generateMockResponse
} from "./mock-provider.js";

export const deepseekProvider = {
    id: "deepseek",

    name: "DeepSeek",

    async analyze(text) {
        if (ENV.AI_MOCK_MODE || ENV.DEEPSEEK_MOCK_MODE) {
            return generateMockResponse(this.name);
        }

        throw new Error(
            "Live DeepSeek integration is not configured."
        );
    }
};