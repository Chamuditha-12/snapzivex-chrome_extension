export const REQUEST_ID_HEADER = "X-Snapzivex-Request-Id";

const sources = {
    EXTENSION_CLICKED: "src/background/background.js",
    SCREENSHOT_CAPTURED: "src/services/capture-service.js",
    BACKEND_REQUEST_SENT: "src/services/api-client.js",
    BACKEND_REQUEST_RECEIVED: "backend/src/routes/analysis-routes.js",
    CLAUDE_ANALYSIS_COMPLETED: "backend/src/providers/claude-provider.js",
    DEEPSEEK_ANALYSIS_COMPLETED: "backend/src/providers/deepseek-provider.js",
    AI_RESPONSES_RECEIVED: "src/services/ai-service.js",
    RESULTS_SAVED: "src/services/popup-service.js",
    POPUP_OPENED: "src/popup/popup.js"
};

const failures = {
    invalidTarget: ["The toolbar event had no usable tab or window.", sources.EXTENSION_CLICKED],
    consent: ["Screenshot consent is missing or changed.", "src/services/consent-service.js"],
    origin: ["The tab is outside the approved test origin.", "src/services/consent-service.js"],
    incognito: ["Capture is blocked in incognito.", sources.EXTENSION_CLICKED],
    missingToken: ["No backend token is saved in this Chrome session.", "src/services/auth-service.js"],
    changed: ["The practice document changed or stopped being visible.", "src/services/test-page-service.js"],
    unsupported: ["The active page is not HTML.", "src/services/test-page-service.js"],
    private: ["This LMS section is blocked for privacy.", "src/services/test-page-service.js"],
    sensitive: ["Editable fields or embedded content blocked capture.", "src/services/test-page-service.js"],
    inspect: ["Chrome could not inspect the active document safely.", "src/services/test-page-service.js"],
    capture: ["Chrome could not capture the visible tab."],
    image: ["Chrome returned an empty or unsupported screenshot."],
    imageSize: ["The screenshot exceeded the extension size limit."],
    backendRequest: ["The extension could not dispatch the backend request."],
    backendResponse: ["The backend did not return a usable response."],
    backendRejected: ["The backend rejected the request."],
    backendTimeout: ["The browser timed out waiting for the backend.", sources.BACKEND_REQUEST_SENT],
    backendConnection: ["The browser could not reach the local backend.", sources.BACKEND_REQUEST_SENT],
    backendAuth: ["The backend rejected or did not receive the access token.", "backend/src/middleware/auth-middleware.js"],
    backendSize: ["The backend rejected a request larger than its JSON limit.", sources.BACKEND_REQUEST_RECEIVED],
    backendFormat: ["The backend rejected the request format.", sources.BACKEND_REQUEST_RECEIVED],
    backendRate: ["The backend rate limit was reached.", "backend/src/server.js"],
    invalidInput: ["The backend rejected the analysis input.", "backend/src/controllers/analysis-controller.js"],
    invalidResponse: ["The backend returned incomplete or malformed provider results."],
    providerResults: ["No provider returned a usable answer."],
    providerModel: ["The configured model does not accept screenshots."],
    providerAuth: ["The AI provider rejected the credential or denied access."],
    providerCredit: ["The AI provider requires available API credit."],
    providerRate: ["The AI provider rate or usage limit was reached."],
    providerTimeout: ["The AI provider timed out."],
    providerConnection: ["The backend could not reach the AI provider."],
    providerRequest: ["The AI provider failed to return a usable answer."],
    storageRead: ["Chrome could not read the saved result.", sources.RESULTS_SAVED],
    storage: ["Chrome could not save the analysis result."],
    popupRegistration: ["Chrome could not register the toolbar popup.", sources.RESULTS_SAVED],
    popupAutomatic: ["Chrome prevented automatic opening. The toolbar fallback is available.", sources.RESULTS_SAVED],
    popupInactive: ["The source tab is no longer active. The toolbar fallback is available.", sources.RESULTS_SAVED],
    popupMissing: ["The popup registration had no matching saved result."],
    popupRender: ["The popup could not retrieve or render its content."],
    cancelled: ["The analysis was cancelled before this stage completed."]
};

const backendFailures = {
    400: "invalidInput", 401: "backendAuth", 413: "backendSize", 415: "backendFormat", 429: "backendRate"
};

export function isDiagnosticId(value) {
    return typeof value === "string" &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export function recordStage(requestId, stage, startedAt, { code, httpStatus, mode } = {}) {
    if (!isDiagnosticId(requestId) || !Object.hasOwn(sources, stage)) return;
    const now = Date.now();
    const failure = code === "backendResponse" || code === "backendRejected" ? backendFailures[httpStatus] ?? code : code;
    const [message, source] = failure && Object.hasOwn(failures, failure)
        ? failures[failure] : ["The stage could not complete."];
    const entry = {
        requestId,
        stage,
        timestamp: new Date(now).toISOString(),
        durationMs: Number.isFinite(startedAt) ? Math.max(0, now - startedAt) : 0,
        status: code ? "FAIL" : "PASS",
        source: (code && source) || sources[stage]
    };
    if (code) entry.error = message;
    if (Number.isInteger(httpStatus) && httpStatus >= 100 && httpStatus <= 599) entry.httpStatus = httpStatus;
    if (mode === "mock" || mode === "live") entry.mode = mode;
    console.debug(`[Snapzivex] ${JSON.stringify(entry)}`);
}
