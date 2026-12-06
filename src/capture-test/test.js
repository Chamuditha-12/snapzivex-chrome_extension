import {
    captureVisibleTab
} from "../services/capture-service.js";

const button = document.getElementById(
    "capture-button"
);

const status = document.getElementById(
    "status"
);

const preview = document.getElementById(
    "screenshot"
);

button.addEventListener("click", async () => {
    try {
        const currentWindow =
            await chrome.windows.getCurrent();

        const screenshot = await captureVisibleTab(
            currentWindow.id
        );

        preview.src = screenshot;
        preview.hidden = false;

        status.textContent = "Capture successful.";

    } catch (error) {
        status.textContent = error.message;
    }
});