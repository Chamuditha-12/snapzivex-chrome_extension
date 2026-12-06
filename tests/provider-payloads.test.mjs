import assert from "node:assert/strict";
import test from "node:test";

test("live SDK adapters send images concurrently in each provider's format", { timeout: 3000 }, async t => {
    Object.assign(process.env, {
        AI_MOCK_MODE: "false",
        CLAUDE_MOCK_MODE: "false",
        DEEPSEEK_MOCK_MODE: "false",
        CLAUDE_API_KEY: "synthetic-test-key",
        DEEPSEEK_API_KEY: "synthetic-test-key",
        CLAUDE_MODEL: "claude-haiku-5-5",
        DEEPSEEK_MODEL: "deepseek-flash"
    });

    const calls = new Map();
    const bothStarted = Promise.withResolvers();
    const signedUpstreams = new Set([
        "https://api.anthropic.com/v1/messages",
        "https://api.deepseek.com/chat/completions"
    ]);
    t.mock.method(globalThis, "fetch", async (input, options) => {
        const url = String(input);
        assert.ok(signedUpstreams.has(url), "Unexpected provider URL");
        calls.set(url, JSON.parse(options.body));
        if (calls.size === signedUpstreams.size) bothStarted.resolve();
        await bothStarted.promise;
        const claude = url.includes("anthropic");
        return Response.json(claude ? {
            content: [{ type: "text", text: "Claude answer." }]
        } : {
            choices: [{ message: { content: "DeepSeek answer." } }]
        });
    });

    const { analyzeInput } = await import("../backend/src/services/ai-service.js");
    const data = "/9j/2Q==";
    const dataUrl = "data:image/jpeg;base64," + data;
    const results = await analyzeInput("Explain a JavaScript variable.", { mediaType: "image/jpeg", data, dataUrl });
    assert.deepEqual(results.map(item => item.state), ["success", "success"]);
    assert.deepEqual(calls.get("https://api.anthropic.com/v1/messages").messages[0].content[1], {
        type: "image", source: { type: "base64", media_type: "image/jpeg", data }
    });
    assert.deepEqual(calls.get("https://api.deepseek.com/chat/completions").messages[1].content[1], {
        type: "image_url", image_url: { url: dataUrl }
    });
});
