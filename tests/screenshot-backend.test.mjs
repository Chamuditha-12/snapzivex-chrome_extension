import assert from "node:assert/strict";
import { once } from "node:events";
import { afterEach, beforeEach, test } from "node:test";
import { isDiagnosticId, REQUEST_ID_HEADER } from "../src/utils/diagnostics.js";

const token = "b".repeat(64);
Object.assign(process.env, {
    HOST: "127.0.0.1",
    PORT: "0",
    BACKEND_ACCESS_TOKEN: token,
    AI_MOCK_MODE: "true",
    CLAUDE_MOCK_MODE: "true",
    DEEPSEEK_MOCK_MODE: "true",
    DEEPSEEK_MODEL: "deepseek-v4-pro",
    CLAUDE_MODEL: "claude-haiku-5-5"
});

const { claudeProvider } = await import("../backend/src/providers/claude-provider.js");
const { deepseekProvider } = await import("../backend/src/providers/deepseek-provider.js");
let server;
let origin;
beforeEach(async () => {
    ({ server } = await import("../backend/src/server.js?" + crypto.randomUUID()));
    if (!server.listening) await once(server, "listening");
    origin = "http://127.0.0.1:" + server.address().port;
});
afterEach(() => new Promise((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve());
}));

const screenshot = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jT9sAAAAASUVORK5CYII=";
const prompt = "Explain why JavaScript const prevents reassignment.";

function request(path, accessToken, rawBody, signal = AbortSignal.timeout(4000)) {
    const headers = { "Content-Type": "application/json" };
    if (accessToken !== undefined) headers["X-Access-Token"] = accessToken;
    return fetch(origin + path, {
        method: rawBody === undefined ? "GET" : "POST",
        headers,
        body: rawBody,
        signal
    });
}

test("health is authenticated and never calls providers", async t => {
    const claude = t.mock.method(claudeProvider, "analyze", () => assert.fail("Health ran Claude"));
    const deepseek = t.mock.method(deepseekProvider, "analyze", () => assert.fail("Health ran DeepSeek"));
    assert.equal((await request("/health")).status, 401);
    assert.equal((await request("/health", "c".repeat(64))).status, 401);
    const response = await request("/health", token);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal((await response.json()).status, "running");
    assert.equal(claude.mock.callCount(), 0);
    assert.equal(deepseek.mock.callCount(), 0);
});

test("authentication rejects the analysis before parsing the screenshot body", async () => {
    assert.equal((await request("/api/analyze", undefined, "{malformed")).status, 401);
    assert.equal((await request("/api/analyze", "c".repeat(64), "{malformed")).status, 401);
    const malformed = await request("/api/analyze", token, "{malformed");
    assert.equal(malformed.status, 400);
    assert.equal((await malformed.json()).message, "Unable to read analysis request.");
});

test("an authenticated screenshot request ID cannot charge providers twice", async t => {
    const started = Promise.withResolvers();
    const finish = Promise.withResolvers();
    const claude = t.mock.method(claudeProvider, "analyze", async () => {
        started.resolve();
        return finish.promise;
    });
    const id = crypto.randomUUID();
    const send = (requestId, accessToken = token) => fetch(origin + "/api/analyze", {
        method: "POST",
        headers: {
            [REQUEST_ID_HEADER]: requestId,
            "X-Access-Token": accessToken,
            "Content-Type": "application/json"
        },
        body: JSON.stringify({ screenshot }),
        signal: AbortSignal.timeout(4000)
    });
    assert.equal((await send(id, "invalid")).status, 401);
    const first = send(id);
    try {
        await started.promise;
        assert.equal((await send(id.toUpperCase())).status, 409);
    } finally {
        finish.resolve("Synthetic answer");
    }
    assert.equal((await first).status, 200);
    assert.equal((await send(id)).status, 409);
    assert.equal((await send(crypto.randomUUID())).status, 200);
    assert.equal(claude.mock.callCount(), 2);
});

test("backend diagnostics retain valid request IDs through auth and rate-limit failures", async t => {
    const debug = t.mock.method(console, "debug", () => {});
    const previous = process.env.SNAPZIVEX_DEV_LOGS;
    process.env.SNAPZIVEX_DEV_LOGS = "1";
    t.after(() => {
        if (previous === undefined) delete process.env.SNAPZIVEX_DEV_LOGS;
        else process.env.SNAPZIVEX_DEV_LOGS = previous;
    });
    const send = requestId => fetch(origin + "/api/analyze", {
        method: "POST",
        headers: { [REQUEST_ID_HEADER]: requestId, "Content-Type": "application/json" },
        body: "{malformed"
    });
    assert.equal((await send("private-invalid-id")).status, 401);
    for (let i = 0; i < 9; i++) assert.equal((await request("/health")).status, 401);
    const requestId = crypto.randomUUID();
    assert.equal((await send(requestId)).status, 429);
    const [authentication, limited] = debug.mock.calls.map(call =>
        JSON.parse(call.arguments[0].slice("[Snapzivex] ".length)));
    assert.ok(isDiagnosticId(authentication.requestId));
    assert.equal(authentication.httpStatus, 401);
    assert.equal(authentication.status, "FAIL");
    assert.equal(limited.requestId, requestId);
    assert.equal(limited.stage, "BACKEND_REQUEST_RECEIVED");
    assert.equal(limited.httpStatus, 429);
    assert.equal(limited.status, "FAIL");
});

test("the backend deadline returns timeout errors for both stalled providers", async t => {
    const timeout = new AbortController();
    const deadline = AbortSignal.timeout.bind(AbortSignal);
    const started = Promise.withResolvers();
    let providerCalls = 0;
    t.mock.method(AbortSignal, "timeout", ms => ms === 20000 ? timeout.signal : deadline(ms));
    t.mock.method(console, "error", () => {});
    const previousImageSupport = deepseekProvider.supportsImages;
    deepseekProvider.supportsImages = true;
    t.after(() => { deepseekProvider.supportsImages = previousImageSupport; });
    for (const provider of [claudeProvider, deepseekProvider]) {
        t.mock.method(provider, "analyze", (text, image, signal) => new Promise((resolve, reject) => {
            signal.addEventListener("abort", () => reject(signal.reason), { once: true });
            if (++providerCalls === 2) started.resolve();
        }));
    }
    const pending = request("/api/analyze", token, JSON.stringify({ screenshot }));
    await started.promise;
    timeout.abort(new DOMException("Synthetic deadline", "TimeoutError"));
    const response = await pending;
    assert.equal(response.status, 200);
    const { results } = await response.json();
    assert.ok(results.every(result => result.state === "error" && /timed out/.test(result.message)));
});

test("unsupported DeepSeek models are skipped for screenshots and available for text", async t => {
    const deepseek = t.mock.method(deepseekProvider, "analyze");
    const vision = await request("/api/analyze", token, JSON.stringify({ screenshot }));
    assert.equal(vision.status, 200);
    assert.deepEqual((await vision.json()).results.map(result => result.state), ["success", "skipped"]);
    assert.equal(deepseek.mock.callCount(), 0);

    const text = await request("/api/analyze", token, JSON.stringify({ text: prompt }));
    assert.equal(text.status, 200);
    assert.deepEqual((await text.json()).results.map(result => result.state), ["success", "success"]);
    assert.equal(deepseek.mock.callCount(), 1);
    assert.equal(deepseek.mock.calls[0].arguments[1], null);
});

test("image-capable providers start in parallel and keep successful results on failure", { timeout: 3500 }, async t => {
    const startedClaude = Promise.withResolvers();
    const startedDeepSeek = Promise.withResolvers();
    const finishClaude = Promise.withResolvers();
    const finishDeepSeek = Promise.withResolvers();

    t.mock.method(claudeProvider, "analyze", async (text, image) => {
        startedClaude.resolve(image);
        return finishClaude.promise;
    });
    t.mock.method(deepseekProvider, "analyze", async (text, image) => {
        startedDeepSeek.resolve(image);
        return finishDeepSeek.promise;
    });

    const logs = [];
    t.mock.method(console, "error", message => logs.push(message));
    deepseekProvider.supportsImages = true;
    const responsePromise = request("/api/analyze", token, JSON.stringify({ screenshot }));
    try {
        const images = await Promise.race([
            Promise.all([startedClaude.promise, startedDeepSeek.promise]),
            new Promise(resolve => setTimeout(resolve, 1000))
        ]);
        assert.equal(images?.length, 2, "Both calls should start before either finishes");
        assert.ok(images.every(image => image?.mediaType === "image/png"));
        finishClaude.resolve("Mock explanation of JavaScript const.");
        finishDeepSeek.reject(Object.assign(new Error("private upstream detail"), { status: 429 }));
        const response = await responsePromise;
        assert.equal(response.status, 200);
        const result = await response.json();
        assert.equal(result.success, true);
        assert.deepEqual(result.results.map(item => item.state), ["success", "error"]);
        assert.deepEqual(logs, ["DeepSeek request failed (HTTP 429)."]);
    } finally {
        finishClaude.resolve("");
        finishDeepSeek.resolve("");
        deepseekProvider.supportsImages = false;
        await responsePromise.catch(() => {});
    }
});

test("rejects remote URLs, mismatched image signatures and oversized requests", async () => {
    const remote = await request("/api/analyze", token, JSON.stringify({ screenshot: "https://example.test/image.png" }));
    assert.equal(remote.status, 400);
    const mismatch = screenshot.replace("data:image/png", "data:image/jpeg");
    assert.equal((await request("/api/analyze", token, JSON.stringify({ screenshot: mismatch }))).status, 400);
    const large = await request(
        "/api/analyze", token,
        JSON.stringify({ screenshot: "A".repeat(6 * 1024 * 1024) })
    );
    assert.equal(large.status, 413);
});

test("a disconnected client cancels both concurrent provider calls", { timeout: 3000 }, async t => {
    const claudeStarted = Promise.withResolvers();
    const deepSeekStarted = Promise.withResolvers();
    const claudeStopped = Promise.withResolvers();
    const deepSeekStopped = Promise.withResolvers();
    const client = new AbortController();
    const logs = [];
    t.mock.method(console, "error", message => logs.push(message));

    function untilCancelled(started, stopped) {
        return (text, image, signal) => new Promise((resolve, reject) => {
            signal.addEventListener("abort", () => {
                stopped.resolve(signal.reason.name);
                reject(signal.reason);
            }, { once: true });
            started.resolve(signal);
        });
    }
    t.mock.method(claudeProvider, "analyze", untilCancelled(claudeStarted, claudeStopped));
    t.mock.method(deepseekProvider, "analyze", untilCancelled(deepSeekStarted, deepSeekStopped));

    const response = request("/api/analyze", token, JSON.stringify({ text: prompt }), client.signal);
    const closed = assert.rejects(response, { name: "AbortError" });
    try {
        const [claudeSignal, deepSeekSignal] = await Promise.all([claudeStarted.promise, deepSeekStarted.promise]);
        assert.equal(claudeSignal, deepSeekSignal);
        client.abort();
        assert.deepEqual(await Promise.all([claudeStopped.promise, deepSeekStopped.promise]), ["AbortError", "AbortError"]);
        await closed;
        assert.deepEqual(logs, []);
    } finally {
        client.abort();
        await closed;
    }
});
