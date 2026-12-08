import {
    getSharingConsent, grantSharingConsent, isCurrentConsent, revokeSharingConsent
} from "../services/consent-service.js";
import { initializeTheme } from "../services/theme-service.js";
import { initializeAuthSettings } from "./auth-settings.js";

initializeTheme();

const status = document.getElementById("setup-status");
const origins = document.getElementById("approved-test-origins");
const allow = document.getElementById("allow-button");

async function loadConsent() {
    const consent = await getSharingConsent();
    if (isCurrentConsent(consent)) {
        origins.value = consent.origins.join("\n");
        status.textContent = "Screenshot sharing is enabled for these origins.";
    }
}

allow.disabled = true;
loadConsent().catch(() => {
    status.textContent = "Unable to read screenshot sharing settings.";
}).finally(() => {
    allow.disabled = false;
});

allow.addEventListener("click", async () => {
    try {
        await grantSharingConsent(origins.value.split(/\r?\n/).map(origin => origin.trim()).filter(Boolean));
        await loadConsent();
        status.textContent = "Origin approvals saved. Click the Snapzivex icon on an authorized practice page.";
    } catch (error) {
        status.textContent = error.message;
    }
});

async function revoke() {
    try {
        await revokeSharingConsent();
        origins.value = "";
        status.textContent = "Screenshot sharing is disabled.";
    } catch {
        status.textContent = "Unable to update screenshot sharing settings.";
    }
}

document.getElementById("decline-button").addEventListener("click", revoke);
document.getElementById("revoke-button").addEventListener("click", revoke);

initializeAuthSettings();
