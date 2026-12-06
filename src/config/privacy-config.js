export const PRIVACY_CONFIG = Object.freeze({
    CONSENT_STORAGE_KEY: "screenshotSharingConsent",

    CONSENT_VERSION: 2,

    PROVIDERS: Object.freeze([
        "Claude (Anthropic)",
        "DeepSeek"
    ]),

    REQUIRE_SCREENSHOT_REVIEW: true
});