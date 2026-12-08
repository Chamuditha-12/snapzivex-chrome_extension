import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import test from "node:test";
import { AUTH_CONFIG } from "../src/config/auth-config.js";
import { PRIVACY_CONFIG } from "../src/config/privacy-config.js";
import { apiRequest } from "../src/services/api-client.js";
import { grantSharingConsent, normalizeTestOrigin } from "../src/services/consent-service.js";
import { RESULTS_POPUP_PORT, TAKE_RESULTS } from "../src/services/result-service.js";

const screenshot = "data:image/jpeg;base64,/9j/2Q==";
const token = "a".repeat(64);
const origin = "https://ugvle.ucsc.cmb.ac.lk";
const source = { id: 1, windowId: 2, url: origin + "/practice/javascript?lesson=1#example" };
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
    approved = [origin], unsafe = false, unsafeAfterCapture = false, reloadDuringCapture = false,
    popupFails = false, request, authenticated = true } = {}) {
    const session = authenticated ? { [AUTH_CONFIG.STORAGE_KEY]: token } : {};
    const local = { [key]: { approved: true, version: consentVersion, origins: approved } };
    const storage = values => ({
        get: async key => ({ [key]: values[key] }),
        set: async data => Object.assign(values, data),
        remove: async key => { delete values[key]; }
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
    let current = source;

    function claim(path, sender = {}) {
        const url = chrome.runtime.getURL(path);
        return new Promise(resolve => message.fire(
            { action: TAKE_RESULTS, id: new URL(url).searchParams.get("results") },
            { id: chrome.runtime.id, url, ...sender }, resolve
        ));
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
                delivered.push((await displayPopup()).results);
            }
        },
        tabs: {
            query: async () => [current],
            captureVisibleTab: async () => { captures++; return screenshot; },
            create: async () => assert.fail("Unexpected tab"),
            onActivated: activated, onUpdated: updated, onRemoved: removed
        },
        scripting: { executeScript: async () => {
            inspections++;
            return [{
                result: !(unsafe || (unsafeAfterCapture && captures > 0)),
                documentId: reloadDuringCapture && captures > 0 ? "replacement" : "original"
            }];
        } },
        storage: { local: { ...storage(local), onChanged: consentChanged }, session: storage(session) }
    };

    t.after(() => { delete globalThis.chrome; });
    await import("../src/background/background.js?" + crypto.randomUUID());
    return {
        click: (tab = source) => { current = tab; click.fire(tab); },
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

test("site approval stores HTTPS or loopback origins without paths, queries, or credentials", async t => {
    for (const url of ["http://example.test", "file:///lesson", "https://name:pass@example.test"]) {
        assert.equal(normalizeTestOrigin(url), null);
    }
    const app = await worker(t);
    await grantSharingConsent([source.url, origin.toUpperCase(), "http://localhost:8080/"]);
    assert.deepEqual(app.local[key].origins, [origin, "http://localhost:8080"]);
});

test("stale approval opens setup before any capture or network request", async t => {
    const app = await worker(t, { consentVersion: PRIVACY_CONFIG.CONSENT_VERSION - 1 });
    app.click();
    await until(() => app.optionsOpened === 1);
    assert.equal(app.captures, 0);
    assert.equal(app.requestLog.length, 0);
});

for (const [description, options, tab] of [
    ["another host", {}, { ...source, url: origin + ".example/lesson" }],
    ["another port", {}, { ...source, url: origin + ":444/lesson" }],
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
    app.click({ ...source, url: origin + "/practice/another?topic=arrays#lesson" });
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

test("replacing the document at the same URL during capture prevents upload", async t => {
    const app = await worker(t, { reloadDuringCapture: true });
    app.click();
    await until(() => app.badge === "!");
    assert.equal(app.captures, 1);
    assert.equal(app.requestLog.length, 0);
});

test("a rejected automatic popup falls back to one toolbar click without a new tab", async t => {
    const app = await worker(t, { popupFails: true });
    app.click();
    await until(() => app.badge === "OK");
    const path = app.popup;
    assert.equal((await app.claim(path, { id: "foreign-extension" })).results, undefined);
    assert.equal(JSON.stringify(app.session).includes(screenshot), false);
    assert.equal((await app.displayPopup()).results.length, 2);
    assert.equal((await app.claim(path)).results, undefined);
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
