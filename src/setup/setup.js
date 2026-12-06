import {
    getSharingConsent, grantSharingConsent, isCurrentConsent, revokeSharingConsent
} from "../services/consent-service.js";
import { initializeTheme } from "../services/theme-service.js";
import { initializeAuthSettings } from "./auth-settings.js";

initializeTheme();

const status = document.getElementById("setup-status");
const pages = document.getElementById("approved-test-pages");
const allow = document.getElementById("allow-button");

async function loadConsent() {
    const consent = await getSharingConsent();
    if (isCurrentConsent(consent)) {
        pages.value = consent.pages.join("\n");
        status.textContent = "Screenshot sharing is enabled for these pages.";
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
        await grantSharingConsent(pages.value.split(/\r?\n/).map(page => page.trim()).filter(Boolean));
        status.textContent = "Page approvals saved. Click the Snapzivex icon on one of these pages.";
    } catch (error) {
        status.textContent = error.message;
    }
});

async function revoke() {
    try {
        await revokeSharingConsent();
        pages.value = "";
        status.textContent = "Screenshot sharing is disabled.";
    } catch {
        status.textContent = "Unable to update screenshot sharing settings.";
    }
}

document.getElementById("decline-button").addEventListener("click", revoke);
document.getElementById("revoke-button").addEventListener("click", revoke);

initializeAuthSettings();
