import {
    getSharingConsent, grantSharingConsent, isCurrentConsent, revokeSharingConsent
} from "../services/consent-service.js";
import { initializeTheme } from "../services/theme-service.js";
import { initializeAuthSettings } from "./auth-settings.js";
import { APP_CONFIG } from "../config/app-config.js";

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

const preview = document.getElementById("local-preview");
const previewStatus = document.getElementById("preview-status");
const previewKey = APP_CONFIG.PREVIEW_MODE_KEY;
chrome.storage.session.get(previewKey).then(data => {
    preview.checked = data[previewKey] === true;
    preview.disabled = false;
}).catch(() => {
    previewStatus.textContent = "Unable to read the preview setting.";
});

preview.addEventListener("change", async () => {
    preview.disabled = true;
    try {
        await chrome.storage.session.set({ [previewKey]: preview.checked });
        previewStatus.textContent = preview.checked
            ? "Preview is on. Click the toolbar icon on an approved page."
            : "Preview is off. Toolbar clicks request analysis.";
    } catch {
        preview.checked = !preview.checked;
        previewStatus.textContent = "Unable to change the preview setting.";
    } finally {
        preview.disabled = false;
    }
});
