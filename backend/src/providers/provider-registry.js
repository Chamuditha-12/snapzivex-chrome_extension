import {
    claudeProvider
} from "./claude-provider.js";

import {
    deepseekProvider
} from "./deepseek-provider.js";

export const AI_PROVIDERS = Object.freeze([
    claudeProvider,
    deepseekProvider
]);