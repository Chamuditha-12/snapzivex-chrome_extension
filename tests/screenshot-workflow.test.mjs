import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import test from "node:test";
import { AUTH_CONFIG } from "../src/config/auth-config.js";
import { PRIVACY_CONFIG } from "../src/config/privacy-config.js";
import { apiRequest } from "../src/services/api-client.js";
import { grantSharingConsent, normalizeTestPage } from "../src/services/consent-service.js";
import { RESULTS_POPUP_PORT, TAKE_RESULTS } from "../src/services/result-service.js";

const screenshot = "data:image/jpeg;base64,/9j/2Q==";
const token = "a".repeat(64);
const source = { id: 1, windowId: 2, url: "https://example.test/javascript" };
const key = PRIVACY_CONFIG.CONSENT_STORAGE_KEY;

function event() {
    const listeners = [];
    return {
        addListener(listener) { listeners.push(listener); },
        fire(...args) { for (const listener of listeners) listener(...args); }
    };
}

async function until(check) {
    for (let i = 0; i < 100; i++) {
        if (check()) return;
        await delay(5);
    }
    assert.fail("Timed out waiting for toolbar workflow");
}

async function worker(t, { consentVersion = PRIVACY_CONFIG.CONSENT_VERSION,
    approved = [source.url], unsafe = false, unsafeAfterCapture = false,
    popupFails = false, request, authenticated = true } = {}) {
    const session = authenticated ? { [AUTH_CONFIG.STORAGE_KEY]: token } : {};
    const local = { [key]: { approved: true, version: consentVersion, pages: approved } };
    const storage = values => ({
        get: async key => ({ [key]: values[key] }),
        set: async data => Object.assign(values, data)
    });
    const requestLog = [];
    const click = event();
    const message = event();
    const connect = event();
    const disconnect = event();
    const activated = event();
    const updated = event();
    const removed = event();
    const consentChanged = event();
    const delivered = [];
    let popup = "";
    let badge = "";
    let opens = 0;
    let captures = 0;
    let optionsOpened = 0;
    let inspections = 0;

    function claim(path, sender = {}) {
        let result;
        const url = chrome.runtime.getURL(path);
        message.fire({ action: TAKE_RESULTS, id: new URL(url).searchParams.get("results") },
            { id: chrome.runtime.id, url, ...sender }, data => { result = data; });
        return result;
    }

    function closePopup() {
        disconnect.fire();
    }

    function displayPopup() {
        connect.fire({
            name: RESULTS_POPUP_PORT,
            sender: { id: chrome.runtime.id, url: chrome.runtime.getURL(popup) },
            onDisconnect: disconnect
        });
        return claim(popup);
    }

    t.mock.method(globalThis, "fetch", async (url, options) => {
        requestLog.push({ url, input: JSON.parse(options.body), authenticated: options.headers["X-Access-Token"] === token });
        return request?.(options.signal) ?? Response.json({ results: [
            { modelId: "claude", state: "success", message: "Mock answer." },
            { modelId: "deepseek", state: "error", message: "Unavailable." }
        ] });
    });

    globalThis.chrome = {
        runtime: {
            id: "test-extension",
            getURL: path => "chrome-extension://test-extension/" + path,
            openOptionsPage: async () => { optionsOpened++; },
            onMessage: message,
            onConnect: connect
        },
        action: {
            onClicked: click,
            setPopup: async ({ tabId, popup: path }) => { assert.equal(tabId, source.id); popup = path; },
            setBadgeText: async ({ text }) => { badge = text; },
            setTitle: async () => {},
            getPopup: async () => popup,
            openPopup: async () => {
                opens++;
                if (popupFails) throw new Error("Popup unavailable");
                delivered.push(displayPopup().results);
            }
        },
        tabs: {
            query: async () => [source],
            captureVisibleTab: async () => { captures++; return screenshot; },
            create: async () => assert.fail("Unexpected tab"),
            onActivated: activated, onUpdated: updated, onRemoved: removed
        },
        scripting: { executeScript: async () => {
            inspections++;
            return [{ result: !(unsafe || (unsafeAfterCapture && captures > 0)) }];
        } },
        storage: { local: { ...storage(local), onChanged: consentChanged }, session: storage(session) }
    };

    t.after(() => { delete globalThis.chrome; });
    await import("../src/background/background.js?" + crypto.randomUUID());
    return {
        click: (tab = source) => click.fire(tab),
        get captures() { return captures; },
        get inspections() { return inspections; },
        get optionsOpened() { return optionsOpened; },
        get opens() { return opens; },
        get popup() { return popup; },
        get badge() { return badge; },
        requestLog, delivered, session, local, claim, closePopup, displayPopup,
        navigate: () => updated.fire(source.id, { status: "loading" }),
        switchTab: () => activated.fire({ windowId: source.windowId, tabId: 99 }),
        revoke: () => {
            delete local[key];
            consentChanged.fire({ [key]: {} });
        }
    };
}

test("site approval normalizes exact HTTPS or loopback URLs and rejects sensitive URL parts", async t => {
    for (const url of ["http://example.test", "file:///lesson", "https://example.test/?x=1",
        "https://example.test/#section", "https://name:pass@example.test"]) {
        assert.equal(normalizeTestPage(url), null);
    }
    const app = await worker(t);
    await grantSharingConsent(["https://EXAMPLE.test/javascript", "https://example.test/javascript", "http://localhost:8080/"]);
    assert.deepEqual(app.local[key].pages, [source.url, "http://localhost:8080/"]);
});

test("stale approval opens setup before any capture or network request", async t => {
    const app = await worker(t, { consentVersion: PRIVACY_CONFIG.CONSENT_VERSION - 1 });
    app.click();
    await until(() => app.optionsOpened === 1);
    assert.equal(app.captures, 0);
    assert.equal(app.requestLog.length, 0);
});

for (const [description, options, tab] of [
    ["another path", {}, { ...source, url: source.url + "/other" }],
    ["incognito", {}, { ...source, incognito: true }],
    ["sensitive page", { unsafe: true }, source],
    ["missing authentication", { authenticated: false }, source]
]) {
    test(description + " prevents capture and upload", async t => {
        const app = await worker(t, options);
        app.click(tab);
        await until(() => app.badge === "!");
        assert.equal(app.captures, 0);
        assert.equal(app.opens, 0);
        assert.equal(app.requestLog.length, 0);
    });
}

test("one click checks, captures and uploads once, then opens compact partial results", async t => {
    const reply = Promise.withResolvers();
    const app = await worker(t, { request: () => reply.promise });
    app.click();
    await until(() => app.requestLog.length === 1);
    app.click();
    assert.equal(app.captures, 1);
    assert.equal(app.inspections, 2);
    assert.equal(app.opens, 0);
    assert.deepEqual(app.requestLog[0], {
        url: "http://127.0.0.1:3000/api/analyze", input: { screenshot }, authenticated: true
    });
    reply.resolve(Response.json({ results: [
        { modelId: "claude", state: "success", message: "Mock answer." },
        { modelId: "deepseek", state: "error", message: "Unavailable." }
    ] }));
    await until(() => app.delivered.length === 1);
    assert.ok(app.popup);
    app.closePopup();
    await until(() => !app.popup);
    assert.deepEqual(app.delivered[0].map(result => result.state), ["success", "error"]);
    assert.deepEqual(Object.keys(app.session), [AUTH_CONFIG.STORAGE_KEY]);
});

test("a page that becomes sensitive during capture never uploads the image", async t => {
    const app = await worker(t, { unsafeAfterCapture: true });
    app.click();
    await until(() => app.badge === "!");
    assert.equal(app.captures, 1);
    assert.equal(app.inspections, 2);
    assert.equal(app.requestLog.length, 0);
    assert.equal(app.opens, 0);
});

test("a rejected automatic popup falls back to one toolbar click without a new tab", async t => {
    const app = await worker(t, { popupFails: true });
    app.click();
    await until(() => app.badge === "OK");
    const path = app.popup;
    assert.equal(app.claim(path, { id: "foreign-extension" }), undefined);
    assert.equal(app.displayPopup().results.length, 2);
    assert.equal(app.claim(path), undefined);
    app.closePopup();
    await until(() => !app.popup);
    assert.equal(app.requestLog.length, 1);
});

for (const operation of ["navigate", "switchTab", "revoke"]) {
    test(operation + " cancels an in-flight analysis", async t => {
        let aborted = false;
        const app = await worker(t, {
            request: signal => new Promise((resolve, reject) => {
                signal.addEventListener("abort", () => {
                    aborted = true;
                    reject(signal.reason);
                }, { once: true });
            })
        });
        app.click();
        await until(() => app.requestLog.length === 1);
        app[operation]();
        await until(() => aborted);
        assert.equal(app.opens, 0);
    });
}

test("a rejected token is reported in the compact results", async t => {
    const app = await worker(t, { request: () => new Response(null, { status: 401 }) });
    app.click();
    await until(() => app.delivered.length === 1);
    assert.ok(app.delivered[0].every(result => result.state === "error" && result.message.includes("Connect the backend")));
    app.closePopup();
    await until(() => !app.popup);
});

test("the API deadline covers the response body", async t => {
    const deadline = new AbortController();
    const bodyStarted = Promise.withResolvers();
    t.mock.method(AbortSignal, "timeout", () => deadline.signal);
    t.mock.method(globalThis, "fetch", async (url, { signal }) => ({
        ok: true,
        json: () => new Promise((resolve, reject) => {
            signal.addEventListener("abort", () => reject(signal.reason), { once: true });
            bodyStarted.resolve();
        })
    }));
    globalThis.chrome = { storage: { session: { get: async () => ({}) } } };
    t.after(() => { delete globalThis.chrome; });
    const response = apiRequest("/health");
    await bodyStarted.promise;
    deadline.abort(new DOMException("Timed out", "TimeoutError"));
    await assert.rejects(response, /API request timed out/);
});
