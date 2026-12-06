import dotenv from "dotenv";

dotenv.config();

export const ENV = Object.freeze({
    PORT: Number(process.env.PORT || 3000),

    HOST: process.env.HOST || "127.0.0.1",

    OPENAI_API_KEY: process.env.OPENAI_API_KEY || "",

    OPENAI_MODEL: process.env.OPENAI_MODEL || "gpt-4o-mini",

    REQUEST_TIMEOUT: 20000,

    MAX_OUTPUT_TOKENS: 500
});