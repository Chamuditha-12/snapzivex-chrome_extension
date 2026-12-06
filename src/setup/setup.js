import {
    grantSharingConsent,
    revokeSharingConsent
} from "../services/consent-service.js";

import {
    initializeAuthSettings
} from "./auth-settings.js";

import {
    initializeTheme
} from "../services/theme-service.js";

initializeTheme();

const status = document.getElementById(
    "setup-status"
);

document.getElementById("allow-button")
    .addEventListener("click", async () => {
        await grantSharingConsent();

        status.textContent =
            "Permission saved. You can close this tab.";
    });

document.getElementById("decline-button")
    .addEventListener("click", async () => {
        await revokeSharingConsent();

        status.textContent =
            "Screenshot sharing is disabled.";
    });

document.getElementById("revoke-button")
    .addEventListener("click", async () => {
        await revokeSharingConsent();

        status.textContent =
            "Screenshot sharing permission revoked.";
    });

initializeAuthSettings();    