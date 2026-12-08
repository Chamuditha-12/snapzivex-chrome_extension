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
        DEEPSEEK_MODEL: "deepseek-flash",
        SNAPZIVEX_DEV_LOGS: "1"
    });

    const calls = new Map();
    const bothStarted = Promise.withResolvers();
    const debug = t.mock.method(console, "debug", () => {});
    const errors = t.mock.method(console, "error", () => {});
    let failureMode;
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
        if (failureMode === "transport") throw new TypeError("Synthetic network detail");
        if (failureMode === "http") {
            return Response.json({ error: { message: "Synthetic upstream detail" } }, { status: claude ? 401 : 504 });
        }
        return Response.json(claude ? {
            content: [{ type: "text", text: "Claude answer." }]
        } : {
            choices: [{ message: { content: "DeepSeek answer." } }]
        });
    });

    const { analyzeInput } = await import("../backend/src/services/ai-service.js");
    const data = "/9j/2Q==";
    const dataUrl = "data:image/jpeg;base64," + data;
    const requestId = crypto.randomUUID();
    const results = await analyzeInput("Explain a JavaScript variable.", { mediaType: "image/jpeg", data, dataUrl }, undefined, requestId);
    assert.deepEqual(results.map(item => item.state), ["success", "success"]);
    assert.deepEqual(calls.get("https://api.anthropic.com/v1/messages").messages[0].content[1], {
        type: "image", source: { type: "base64", media_type: "image/jpeg", data }
    });
    assert.deepEqual(calls.get("https://api.deepseek.com/chat/completions").messages[1].content[1], {
        type: "image_url", image_url: { url: dataUrl }
    });
    assert.ok(results.every(result => result.mode === "live"));
    const stages = debug.mock.calls.map(call => JSON.parse(call.arguments[0].slice("[Snapzivex] ".length)));
    assert.deepEqual(stages.map(entry => entry.stage).sort(), [
        "CLAUDE_ANALYSIS_COMPLETED", "DEEPSEEK_ANALYSIS_COMPLETED"
    ]);
    assert.ok(stages.every(entry => entry.requestId === requestId && entry.mode === "live" && entry.status === "PASS"));

    failureMode = "http";
    const failed = await analyzeInput("Describe the test image.", { mediaType: "image/jpeg", data, dataUrl });
    assert.match(failed[0].message, /rejected the API key/);
    assert.match(failed[1].message, /provider timed out/i);
    const failures = debug.mock.calls.slice(2).map(call => JSON.parse(call.arguments[0].slice("[Snapzivex] ".length)));
    assert.deepEqual(failures.map(entry => entry.httpStatus).sort(), [401, 504]);
    assert.ok(failures.every(entry => entry.status === "FAIL" && !entry.error.includes("Synthetic upstream detail")));
    assert.deepEqual(errors.mock.calls.map(call => call.arguments[0]).sort(), [
        "Claude request failed (HTTP 401).",
        "DeepSeek request failed (HTTP 504)."
    ]);

    failureMode = "transport";
    const disconnected = await analyzeInput("Describe the test image.", { mediaType: "image/jpeg", data, dataUrl });
    assert.ok(disconnected.every(result => result.state === "error" && /could not reach this AI provider/.test(result.message)));
    assert.deepEqual(errors.mock.calls.slice(2).map(call => call.arguments[0]).sort(), [
        "Claude request failed (connection failed).",
        "DeepSeek request failed (connection failed)."
    ]);
});
