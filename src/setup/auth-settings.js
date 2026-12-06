import {
    saveAccessToken,
    removeAccessToken,
    isAuthenticated
} from "../services/auth-service.js";

import {
    analyzeText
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
    });

    connect.addEventListener("click", async () => {
        connect.disabled = true;
        disconnect.disabled = true;
        status.textContent = "Connecting...";

        try {
            await saveAccessToken(input.value);

            const results = await analyzeText(
                "Backend connection test."
            );

            if (!results.some(result => result.state === "success")) {
                throw new Error("Provider test failed.");
            }

            status.textContent = "Connected successfully";
            input.value = "";

        } catch (error) {
            await removeAccessToken();
            status.textContent = error.message;

        } finally {
            connect.disabled = false;
            disconnect.disabled = false;
        }
    });

    disconnect.addEventListener("click", async () => {
        await removeAccessToken();

        input.value = "";
        status.textContent = "Disconnected";
    });
}