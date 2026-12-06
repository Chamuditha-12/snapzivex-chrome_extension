import dotenv from "dotenv";

dotenv.config();

export const ENV = Object.freeze({
    PORT: Number(process.env.PORT || 3000),

    HOST: process.env.HOST || "127.0.0.1",

    BACKEND_ACCESS_TOKEN:
    process.env.BACKEND_ACCESS_TOKEN || "",

    CLAUDE_MOCK_MODE:
    process.env.CLAUDE_MOCK_MODE !== "false",

    DEEPSEEK_MOCK_MODE:
    process.env.DEEPSEEK_MOCK_MODE !== "false",

    AI_MOCK_MODE: process.env.AI_MOCK_MODE !== "false",

    CLAUDE_API_KEY: process.env.CLAUDE_API_KEY || "",

    CLAUDE_MODEL: process.env.CLAUDE_MODEL || "",

    DEEPSEEK_API_KEY: process.env.DEEPSEEK_API_KEY || "",

    DEEPSEEK_MODEL:
        process.env.DEEPSEEK_MODEL || "deepseek-flash",

    DEEPSEEK_THINKING:
        process.env.DEEPSEEK_THINKING || "enabled",

    DEEPSEEK_REASONING_EFFORT:
        process.env.DEEPSEEK_REASONING_EFFORT || "high",

    REQUEST_TIMEOUT: 20000,

    MAX_OUTPUT_TOKENS: 500
});