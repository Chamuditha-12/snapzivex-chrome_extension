import {
    saveAccessToken,
    removeAccessToken,
    isAuthenticated,
    normalizeAccessToken
} from "../services/auth-service.js";
import { BackendRequestError } from "../services/api-client.js";

import {
    checkBackendHealth
} from "../services/ai-service.js";

export function initializeAuthSettings() {
    const input = document.getElementById("backend-token");
    const connect = document.getElementById("connect-backend");
    const disconnect = document.getElementById("disconnect-backend");
    const status = document.getElementById("backend-status");

    if (!input || !connect || !disconnect || !status) {
        return;
    }

    isAuthenticated().then(authenticated => {
        status.textContent = authenticated
            ? "Token configured"
            : "Not connected";
    }).catch(() => { status.textContent = "Unable to read connection settings."; });

    connect.addEventListener("click", async () => {
        connect.disabled = true;
        disconnect.disabled = true;
        status.textContent = "Connecting...";

        try {
            const token = normalizeAccessToken(input.value);
            const health = await checkBackendHealth(token);
            if (health?.success !== true) {
                throw new BackendRequestError("Invalid backend health response.");
            }
            await saveAccessToken(token);

            status.textContent = "Connected successfully";
            input.value = "";

        } catch (error) {
            status.textContent = error instanceof BackendRequestError || error.message === "Invalid access token."
                ? error.message
                : "Unable to save connection settings.";

        } finally {
            connect.disabled = false;
            disconnect.disabled = false;
        }
    });

    disconnect.addEventListener("click", async () => {
        try {
            await removeAccessToken();
            input.value = "";
            status.textContent = "Disconnected";
        } catch {
            status.textContent = "Unable to disconnect the backend.";
        }
    });
}
