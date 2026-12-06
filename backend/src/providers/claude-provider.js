import { ENV } from "../config/env.js";

import {
    generateMockResponse
} from "./mock-provider.js";

export const claudeProvider = {
    id: "claude",

    name: "Claude",

    async analyze(text) {
        if (ENV.AI_MOCK_MODE) {
            return generateMockResponse(this.name);
        }

        throw new Error(
            "Live Claude integration is not configured."
        );
    }
};