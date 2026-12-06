import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import test from "node:test";
import { APP_CONFIG } from "../src/config/app-config.js";
import { AUTH_CONFIG } from "../src/config/auth-config.js";
import { PRIVACY_CONFIG } from "../src/config/privacy-config.js";
import { apiRequest } from "../src/services/api-client.js";
import { getReviewUrl, REVIEW_ACTIONS } from "../src/services/pending-review-service.js";
import { TAKE_RESULTS } from "../src/services/result-service.js";

const screenshot = "data:image/jpeg;base64,/9j/2Q==";
const accessToken = "a".repeat(64);
const source = { id: 1, windowId: 2, active: true, url: "https://example.test/javascript" };
const key = APP_CONFIG.PENDING_REVIEW_STORAGE_KEY;
const imageKey = APP_CONFIG.SCREENSHOT_STORAGE_KEY;

function createEvent() {
    const listeners = [];
    return {
        addListener(listener) {
            listeners.push(listener);
        },
        emit(...args) {
            return listeners.map(listener => listener(...args));
        }
    };
}

async function until(read) {
    for (let attempt = 0; attempt < 100; attempt++) {
        const value = read();
        if (value) {
            return value;
        }
        await delay(5);
    }
    assert.fail("Timed out waiting for screenshot workflow");
}

async function worker(t, {
    consentVersion = PRIVACY_CONFIG.CONSENT_VERSION, popupFails = false, request, initialReview
} = {}) {
    const local = {
        [PRIVACY_CONFIG.CONSENT_STORAGE_KEY]: { approved: true, version: consentVersion }
    };
    const session = { [AUTH_CONFIG.STORAGE_KEY]: accessToken };
    if (initialReview) {
        session[key] = initialReview;
        session[imageKey] = screenshot;
    }
    const reads = [];
    const storage = (values, record = () => {}) => ({
        get: async keys => {
            const items = [keys].flat();
            record(items);
            return Object.fromEntries(items.map(key => [key, values[key]]));
        },
        set: async data => Object.assign(values, structuredClone(data)),
        remove: async keys => {
            for (const item of [keys].flat()) delete values[item];
        }
    });
    const tabs = new Map([[source.id, source]]);
    const requests = [];
    const opened = [];
    const delivered = [];
    const alarms = new Set();
    const click = createEvent();
    const message = createEvent();
    const closed = createEvent();
    const storageChanged = createEvent();
    const alarm = createEvent();
    let active = source;
    let captures = 0;
    let optionsOpened = 0;
    let popup = "";
    let nextTabId = 10;

    function send(messageData, sender) {
        return new Promise(resolve => {
            const [keptOpen] = message.emit(messageData, sender, resolve);
            if (!keptOpen) resolve(undefined);
        });
    }

    function claimResults(url) {
        const id = new URL(url).searchParams.get("results");
        return send({ action: TAKE_RESULTS, id }, { id: chrome.runtime.id, url });
    }

    async function loadResults(url) {
        const response = await claimResults(url);
        if (response) {
            delivered.push({ url, results: response.results });
        }
    }

    t.mock.method(globalThis, "fetch", async (url, options) => {
        const input = JSON.parse(options.body);
        const validToken = options.headers[AUTH_CONFIG.HEADER_NAME] === accessToken;
        requests.push({ url, input, validToken, previewCleared: !session[key] && !session[imageKey] });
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
            sendMessage: async () => {},
            onMessage: message
        },
        action: {
            onClicked: click,
            setPopup: async options => { popup = options.popup; },
            openPopup: async () => {
                if (popupFails) throw new Error("Popup unavailable");
                opened.push(popup);
                await loadResults(chrome.runtime.getURL(popup));
            }
        },
        alarms: {
            create: async id => { alarms.add(id); },
            clear: async id => alarms.delete(id),
            onAlarm: alarm
        },
        tabs: {
            query: async () => [active],
            captureVisibleTab: async windowId => {
                assert.equal(windowId, source.windowId);
                captures++;
                return screenshot;
            },
            create: async ({ windowId = source.windowId, url }) => {
                const tab = { id: nextTabId++, windowId, url };
                tabs.set(tab.id, tab);
                active = tab;
                if (url.includes("?results=")) await loadResults(url);
                return tab;
            },
            update: async (id, changes) => {
                const tab = tabs.get(id);
                if (!tab) throw new Error("Tab closed");
                Object.assign(tab, changes);
                if (changes.active) active = tab;
                if (changes.url?.includes("?results=")) await loadResults(changes.url);
                return tab;
            },
            get: async id => {
                if (!tabs.has(id)) throw new Error("Tab closed");
                return tabs.get(id);
            },
            remove: async id => {
                tabs.delete(id);
                closed.emit(id);
            },
            onRemoved: closed
        },
        windows: { update: async () => {} },
        storage: {
            local: { ...storage(local), onChanged: storageChanged },
            session: storage(session, keys => reads.push(keys))
        }
    };
    t.after(() => { delete globalThis.chrome; });
    await import("../src/background/background.js?" + crypto.randomUUID());

    return {
        session,
        requests,
        opened,
        delivered,
        reads,
        claimResults,
        tabs,
        alarms,
        get captures() { return captures; },
        get optionsOpened() { return optionsOpened; },
        get popup() { return popup; },
        click() { click.emit(source); },
        expire(id) { alarm.emit({ name: id }); },
        close: id => chrome.tabs.remove(id),
        revoke() {
            delete local[PRIVACY_CONFIG.CONSENT_STORAGE_KEY];
            storageChanged.emit({ [PRIVACY_CONFIG.CONSENT_STORAGE_KEY]: {} });
        },
        async capture() {
            click.emit(source);
            return until(() => {
                const pending = session[key];
                return pending && tabs.get(pending.tabId)?.url === getReviewUrl(pending.id) && pending;
            });
        },
        respond(pending, action, senderChanges) {
            const sender = {
                id: chrome.runtime.id,
                url: getReviewUrl(pending.id),
                tab: { id: pending.tabId },
                ...senderChanges
            };
            return send({ action, id: pending.id }, sender);
        },
        async ready(pending) {
            await delay(0);
            assert.equal(session[key]?.id, pending.id);
        }
    };
}

test("capture requires current consent and never starts automatically", async t => {
    const app = await worker(t, { consentVersion: PRIVACY_CONFIG.CONSENT_VERSION - 1 });
    assert.equal(app.captures, 0);
    app.click();
    await until(() => app.optionsOpened);
    assert.equal(app.captures, 0);
    assert.equal(app.requests.length, 0);
});

test("confirmation claims the screenshot once and preserves partial results", { timeout: 3000 }, async t => {
    const reply = Promise.withResolvers();
    const app = await worker(t, { popupFails: true, request: () => reply.promise });
    const pending = await app.capture();
    await app.ready(pending);
    assert.equal(app.requests.length, 0);
    assert.equal(app.alarms.has(pending.id), true);

    const foreign = await app.respond(pending, REVIEW_ACTIONS.CONFIRM, { url: source.url });
    assert.equal(foreign, undefined);
    const otherTab = await app.respond(pending, REVIEW_ACTIONS.CONFIRM, { tab: { id: source.id } });
    assert.equal(otherTab.status, "expired");

    const confirmed = app.respond(pending, REVIEW_ACTIONS.CONFIRM);
    await until(() => app.requests.length === 1);
    assert.equal(app.session[key], undefined);
    assert.equal(app.alarms.has(pending.id), false);
    assert.deepEqual(app.requests[0], {
        url: "http://127.0.0.1:3000/api/analyze",
        input: { screenshot },
        validToken: true,
        previewCleared: true
    });
    const duplicate = await app.respond(pending, REVIEW_ACTIONS.CONFIRM);
    assert.equal(duplicate.status, "busy");
    app.click();
    assert.equal(app.captures, 1);

    reply.resolve(Response.json({ results: [
        { modelId: "claude", state: "success", message: "Mock answer." },
        { modelId: "deepseek", state: "error", message: "Unavailable." }
    ] }));
    assert.equal((await confirmed).status, "complete");
    const [{ url, results }] = app.delivered;
    assert.deepEqual(results.map(result => result.state), ["success", "error"]);
    assert.match(app.tabs.get(pending.tabId).url, /\?results=[a-f\d-]+&view=tab$/);
    assert.equal(await app.claimResults(url), undefined);
    assert.deepEqual(Object.keys(app.session), [AUTH_CONFIG.STORAGE_KEY]);
    assert.equal(app.popup, "");
    assert.equal(app.requests.length, 1);
});

test("cancellation discards the screenshot without sending it", async t => {
    const app = await worker(t);
    const pending = await app.capture();
    await app.ready(pending);
    assert.equal((await app.respond(pending, REVIEW_ACTIONS.CANCEL)).status, "cancelled");
    assert.equal(app.session[key], undefined);
    assert.equal(app.session[imageKey], undefined);
    assert.equal(app.alarms.has(pending.id), false);
    assert.equal((await app.respond(pending, REVIEW_ACTIONS.CONFIRM)).status, "expired");
    assert.equal(app.requests.length, 0);
    assert.equal(app.opened.length, 0);
});

test("closing the review discards the screenshot without sending it", async t => {
    const app = await worker(t);
    const pending = await app.capture();
    await app.ready(pending);
    await app.close(pending.tabId);
    await until(() => !app.session[key]);
    assert.equal(app.session[imageKey], undefined);
    assert.equal(app.alarms.has(pending.id), false);
    assert.equal(app.requests.length, 0);
});

test("consent revocation invalidates a pending review", async t => {
    const app = await worker(t);
    const pending = await app.capture();
    await app.ready(pending);
    app.revoke();
    await until(() => !app.session[key]);
    assert.equal(app.session[imageKey], undefined);
    assert.equal((await app.respond(pending, REVIEW_ACTIONS.CONFIRM)).status, "expired");
    assert.equal(app.requests.length, 0);
});

test("the review alarm removes an abandoned screenshot", async t => {
    const app = await worker(t);
    const pending = await app.capture();
    await app.ready(pending);
    app.expire(pending.id);
    await until(() => !app.session[key]);
    assert.equal(app.session[imageKey], undefined);
    assert.equal(app.requests.length, 0);
});

test("backend authentication failure is shown in the results popup", async t => {
    const app = await worker(t, { request: () => new Response(null, { status: 401 }) });
    const pending = await app.capture();
    await app.ready(pending);
    assert.equal((await app.respond(pending, REVIEW_ACTIONS.CONFIRM)).status, "complete");
    assert.equal(app.session[key], undefined);
    assert.equal(app.opened.length, 1);
    assert.ok(app.opened[0].startsWith(APP_CONFIG.POPUP_PATH + "?results="));
    assert.equal(app.popup, "");
    assert.ok(app.delivered[0].results.every(
        result => result.state === "error" && result.message.includes("Connect the backend")
    ));
});

test("a restarted worker reads only metadata once for unrelated tab closures", async t => {
    const app = await worker(t, { initialReview: {
        id: "previous-review", tabId: 10, windowId: source.windowId,
        expiresAt: Date.now() + APP_CONFIG.REVIEW_TIMEOUT
    } });
    for (let tabId = 100; tabId < 200; tabId++) await app.close(tabId);
    await until(() => app.reads.length === 1);
    assert.deepEqual(app.reads, [[key]]);
    assert.equal(app.session[imageKey], screenshot);
    await app.close(10);
    await until(() => !app.session[key]);
    assert.equal(app.session[imageKey], undefined);
    assert.deepEqual(app.reads, [[key]]);
});

test("a restarted worker discards expired metadata and payload without reading the image", async t => {
    const app = await worker(t, { initialReview: {
        id: "expired-review", tabId: 10, windowId: source.windowId,
        expiresAt: Date.now() - 100
    } });
    await app.close(100);
    await until(() => !app.session[key]);
    assert.equal(app.session[imageKey], undefined);
    assert.deepEqual(app.reads, [[key]]);
});

for (const cancel of ["explicit cancellation", "consent revocation"]) {
    test(cancel + " aborts a running request without delivering results", async t => {
        const cancelled = Promise.withResolvers();
        const app = await worker(t, {
            request: signal => {
                signal.addEventListener("abort", () => cancelled.reject(signal.reason), { once: true });
                return cancelled.promise;
            }
        });
        const pending = await app.capture();
        const analysis = app.respond(pending, REVIEW_ACTIONS.CONFIRM);
        await until(() => app.requests.length === 1);
        if (cancel === "explicit cancellation") {
            assert.equal((await app.respond(pending, REVIEW_ACTIONS.CANCEL)).status, "cancelled");
        } else {
            app.revoke();
        }
        assert.equal((await analysis).status, "cancelled");
        assert.deepEqual(Object.keys(app.session), [AUTH_CONFIG.STORAGE_KEY]);
        assert.equal(app.opened.length, 0);
    });
}

test("the API deadline covers reading the response body", async t => {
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
