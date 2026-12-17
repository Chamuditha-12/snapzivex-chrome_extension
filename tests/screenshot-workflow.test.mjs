import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import test from "node:test";
import { AUTH_CONFIG } from "../src/config/auth-config.js";
import { CAPTURE_CONFIG } from "../src/config/capture-config.js";
import { PRIVACY_CONFIG } from "../src/config/privacy-config.js";
import { apiRequest } from "../src/services/api-client.js";
import { grantSharingConsent, normalizeTestOrigin } from "../src/services/consent-service.js";
import { getResultsPath, TAKE_RESULTS } from "../src/services/result-service.js";
import { isDiagnosticId, recordStage, REQUEST_ID_HEADER } from "../src/utils/diagnostics.js";

const screenshot = "data:image/jpeg;base64,/9j/2Q==";
const token = "a".repeat(64);
const origin = "https://practice.snapzivex.test";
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
    popupFails = false, registrationFailures = 0, sessionReadFails = false,
    capture = () => screenshot, request, authenticated = true } = {}) {
    const session = authenticated ? { [AUTH_CONFIG.STORAGE_KEY]: token } : {};
    const local = { [key]: { approved: true, version: consentVersion, origins: approved } };
    const storage = values => ({
        get: async key => ({ [key]: values[key] }),
        set: async data => Object.assign(values, data),
        remove: async key => { delete values[key]; }
    });
    const requestLog = [];
    const requestIds = [];
    const click = event();
    const message = event();
    const alarms = new Map();
    const alarm = event();
    const activated = event();
    const updated = event();
    const removed = event();
    const consentChanged = event();
    const sessionChanged = event();
    const delivered = [];
    let popup = "";
    let badge = "";
    let title;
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

    function displayPopup() {
        return claim(popup);
    }

    t.mock.method(globalThis, "fetch", async (url, options) => {
        requestLog.push({ url, input: JSON.parse(options.body), authenticated: options.headers["X-Access-Token"] === token });
        requestIds.push(options.headers[REQUEST_ID_HEADER]);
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
            onMessage: message
        },
        action: {
            onClicked: click,
            setPopup: async ({ tabId, popup: path }) => {
                assert.equal(tabId, source.id);
                if (path && registrationFailures > 0) {
                    registrationFailures--;
                    throw new Error("Registration unavailable");
                }
                popup = path;
            },
            setBadgeText: async ({ text }) => { badge = text; },
            setBadgeBackgroundColor: async () => {},
            setTitle: async ({ title: text }) => { title = text; },
            getPopup: async () => popup,
            openPopup: async () => {
                opens++;
                if (popupFails) throw new Error("Popup unavailable");
                delivered.push((await displayPopup()).content);
            }
        },
        tabs: {
            query: async () => [current],
            captureVisibleTab: async () => { captures++; return capture(); },
            create: async () => assert.fail("Unexpected tab"),
            onActivated: activated, onUpdated: updated, onRemoved: removed
        },
        scripting: { executeScript: async () => {
            inspections++;
            return [{
                result: unsafe || (unsafeAfterCapture && captures > 0) ? "sensitive" : "eligible",
                documentId: reloadDuringCapture && captures > 0 ? "replacement" : "original"
            }];
        } },
        alarms: {
            onAlarm: alarm,
            create: async (name, when) => { alarms.set(name, when); },
            clear: async name => alarms.delete(name)
        },
        storage: {
            local: { ...storage(local), onChanged: consentChanged },
            session: {
                ...storage(session),
                get: async key => {
                    if (sessionReadFails && key === "pendingAnalysisResults") throw new Error("Private storage detail");
                    return { [key]: session[key] };
                },
                onChanged: sessionChanged
            }
        }
    };

    t.after(() => { delete globalThis.chrome; });
    await import("../src/background/background.js?" + crypto.randomUUID());
    return {
        click: (tab = current) => { current = tab; click.fire(tab); },
        get captures() { return captures; },
        get inspections() { return inspections; },
        get optionsOpened() { return optionsOpened; },
        get opens() { return opens; },
        get popup() { return popup; },
        get badge() { return badge; },
        get title() { return title; },
        requestLog, requestIds, delivered, session, local, claim, displayPopup, alarms,
        seedOrphan: () => {
            popup = getResultsPath(crypto.randomUUID(), source.id);
            badge = "!";
        },
        expire: name => alarm.fire({ name }),
        navigate: () => updated.fire(source.id, { status: "loading" }),
        switchTab: () => activated.fire({ windowId: source.windowId, tabId: 99 }),
        disconnect: () => {
            delete session[AUTH_CONFIG.STORAGE_KEY];
            sessionChanged.fire({ [AUTH_CONFIG.STORAGE_KEY]: { oldValue: token } });
        },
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

for (const [description, options, tab, message, settings = false] of [
    ["another host", {}, { ...source, url: origin + ".example/lesson" }, /origin is unapproved/, true],
    ["another port", {}, { ...source, url: origin + ":444/lesson" }, /origin is unapproved/, true],
    ["incognito", {}, { ...source, incognito: true }, /blocked in incognito/],
    ["sensitive page", { unsafe: true }, source, /editable fields or embedded content/],
    ["missing authentication", { authenticated: false }, source, /No backend token/, true]
]) {
    test(description + " displays an explanation without capturing or uploading", async t => {
        const app = await worker(t, options);
        app.click(tab);
        await until(() => app.delivered.length === 1);
        assert.match(app.delivered[0].notice, message);
        assert.equal(app.delivered[0].showSettings, settings);
        assert.equal(app.captures, 0);
        assert.equal(app.opens, 1);
        assert.equal(app.badge, "");
        assert.equal(app.requestLog.length, 0);
    });
}

test("one click checks, captures and uploads once, then opens compact partial results", async t => {
    const debug = t.mock.method(console, "debug", () => {});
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
    assert.equal(app.popup, "");
    assert.deepEqual(app.delivered[0].results.map(result => result.state), ["success", "error"]);
    assert.deepEqual(Object.keys(app.session), [AUTH_CONFIG.STORAGE_KEY]);
    assert.equal(app.alarms.size, 0);
    const stages = debug.mock.calls.map(call => JSON.parse(call.arguments[0].slice("[Snapzivex] ".length)));
    assert.deepEqual(stages.map(entry => entry.stage), [
        "EXTENSION_CLICKED", "SCREENSHOT_CAPTURED", "BACKEND_REQUEST_SENT",
        "AI_RESPONSES_RECEIVED", "RESULTS_SAVED"
    ]);
    assert.ok(isDiagnosticId(app.requestIds[0]));
    assert.ok(stages.every(entry => entry.requestId === app.requestIds[0] && entry.status === "PASS"));
    assert.ok(stages.every(entry => entry.durationMs >= 0 && Number.isFinite(Date.parse(entry.timestamp))));
    assert.equal(stages.find(entry => entry.stage === "AI_RESPONSES_RECEIVED").httpStatus, 200);
});

test("an orphaned toolbar popup clears its registration and allows the next analysis", async t => {
    const app = await worker(t);
    app.seedOrphan();
    assert.equal((await app.displayPopup()).content, undefined);
    assert.equal(app.popup, "");
    assert.equal(app.badge, "");
    app.click();
    await until(() => app.delivered.length === 1);
    assert.equal(app.delivered[0].results.length, 2);
});

test("a storage read failure identifies the stage before capture", async t => {
    const debug = t.mock.method(console, "debug", () => {});
    const app = await worker(t, { sessionReadFails: true });
    app.click();
    await until(() => app.badge === "!");
    const entry = JSON.parse(debug.mock.calls[0].arguments[0].slice("[Snapzivex] ".length));
    assert.equal(entry.stage, "EXTENSION_CLICKED");
    assert.equal(entry.status, "FAIL");
    assert.equal(entry.source, "src/services/popup-service.js");
    assert.equal(entry.error, "Chrome could not read the saved result.");
    assert.equal(app.captures, 0);
});

test("diagnostic logs reject arbitrary IDs and omit unsafe details", t => {
    const debug = t.mock.method(console, "debug", () => {});
    recordStage("private-token", "EXTENSION_CLICKED", Date.now());
    recordStage(crypto.randomUUID(), "SCREENSHOT_CAPTURED", Date.now(), {
        code: "private error body", mode: "private mode", httpStatus: "private data", screenshot
    });
    assert.equal(debug.mock.callCount(), 1);
    const entry = JSON.parse(debug.mock.calls[0].arguments[0].slice("[Snapzivex] ".length));
    assert.equal(entry.status, "FAIL");
    assert.equal(entry.error, "The stage could not complete.");
    assert.deepEqual(Object.keys(entry), ["requestId", "stage", "timestamp", "durationMs", "status", "source", "error"]);
});

test("a page that becomes sensitive during capture never uploads the image", async t => {
    const app = await worker(t, { unsafeAfterCapture: true });
    app.click();
    await until(() => app.delivered.length === 1);
    assert.match(app.delivered[0].notice, /editable fields/);
    assert.equal(app.captures, 1);
    assert.equal(app.inspections, 2);
    assert.equal(app.requestLog.length, 0);
    assert.equal(app.opens, 1);
});

test("replacing the document at the same URL during capture prevents upload", async t => {
    const app = await worker(t, { reloadDuringCapture: true });
    app.click();
    await until(() => app.delivered.length === 1);
    assert.match(app.delivered[0].notice, /reloaded during capture/);
    assert.equal(app.captures, 1);
    assert.equal(app.requestLog.length, 0);
});

test("a rejected automatic popup falls back to one toolbar click without a new tab", async t => {
    const app = await worker(t, { popupFails: true });
    app.click();
    await until(() => app.badge === "OK");
    const path = app.popup;
    assert.equal((await app.claim(path, { id: "foreign-extension" })).content, undefined);
    assert.equal(JSON.stringify(app.session).includes(screenshot), false);
    assert.equal((await app.displayPopup()).content.results.length, 2);
    assert.equal((await app.claim(path)).content, undefined);
    assert.equal(app.popup, "");
    assert.equal(app.requestLog.length, 1);
});

test("an unopened result is erased when its alarm expires", async t => {
    const app = await worker(t, { popupFails: true });
    app.click();
    await until(() => app.badge === "OK");
    const path = app.popup;
    const [[name, { when }]] = app.alarms;
    t.mock.method(Date, "now", () => when + 1);
    app.expire(name);
    await until(() => !app.popup && app.badge === "");
    assert.equal((await app.claim(path)).content, undefined);
    assert.deepEqual(Object.keys(app.session), [AUTH_CONFIG.STORAGE_KEY]);
    assert.equal(app.alarms.size, 0);
});

test("a blocked auto-open leaves an actionable error and navigation clears it", async t => {
    const app = await worker(t, { authenticated: false, popupFails: true });
    app.click();
    await until(() => app.opens === 1);
    assert.equal(app.badge, "!");
    assert.match(app.title, /No backend token.*Click to open/);
    const path = app.popup;
    app.navigate();
    await until(() => app.badge === "" && app.popup === "");
    assert.equal((await app.claim(path)).content, undefined);
    assert.equal(app.requestLog.length, 0);
});

test("retrying popup registration opens the saved notice without recapturing", async t => {
    const app = await worker(t, { authenticated: false, registrationFailures: 1 });
    app.click();
    await until(() => /Click to try opening/.test(app.title));
    assert.equal(app.popup, "");
    // Wait out the first click handler before simulating a second user action.
    await delay(5);
    app.click();
    await until(() => app.delivered.length === 1);
    assert.match(app.delivered[0].notice, /No backend token/);
    assert.equal(app.captures, 0);
    assert.equal(app.badge, "");
});

test("provider failures use the warning badge and keep their individual results", async t => {
    const results = [
        { modelId: "claude", state: "error", message: "Provider timed out." },
        { modelId: "deepseek", state: "skipped", message: "Unsupported image input." }
    ];
    const app = await worker(t, { popupFails: true, request: () => Response.json({ results }) });
    app.click();
    await until(() => app.opens === 1);
    assert.equal(app.badge, "!");
    assert.match(app.title, /no AI answers/);
    assert.deepEqual((await app.displayPopup()).content.results, results);
    assert.equal(app.badge, "");
});

for (const [capture, message] of [
    [() => { throw new Error("Restricted capture"); }, /Chrome could not capture/],
    [() => "data:image/gif;base64,AAAA", /unsupported screenshot/],
    [() => screenshot + "A".repeat(CAPTURE_CONFIG.MAX_DATA_URL_LENGTH), /screenshot is too large/]
]) {
    test(`capture failure ${message} is displayed without uploading`, async t => {
        const app = await worker(t, { capture });
        app.click();
        await until(() => app.delivered.length === 1);
        assert.match(app.delivered[0].notice, message);
        assert.equal(app.requestLog.length, 0);
        assert.equal(app.badge, "");
    });
}

for (const operation of ["navigate", "switchTab", "revoke", "disconnect"]) {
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

for (const [status, message] of [
    [401, "Connect the backend"],
    [413, "size limit"],
    [415, "screenshot format"],
    [429, "Too many requests"],
    [200, "incomplete or invalid provider results"]
]) {
    test(`backend status ${status} with no results is reported in the compact popup`, async t => {
        const app = await worker(t, { request: () => Response.json({}, { status }) });
        app.click();
        await until(() => app.delivered.length === 1);
        assert.ok(app.delivered[0].notice.includes(message));
        assert.equal(app.delivered[0].showSettings, status === 401);
        assert.equal(app.popup, "");
    });
}

test("an unreachable backend displays a connection error", async t => {
    const app = await worker(t, {
        request: () => { throw new TypeError("Synthetic network error"); }
    });
    app.click();
    await until(() => app.delivered.length === 1);
    assert.match(app.delivered[0].notice, /Could not reach the local backend/);
    assert.equal(app.badge, "");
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
    const response = apiRequest("/health", { accessToken: token });
    await bodyStarted.promise;
    deadline.abort(new DOMException("Timed out", "TimeoutError"));
    await assert.rejects(response, /backend request timed out/);
});
