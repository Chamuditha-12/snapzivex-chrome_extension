import {
    APP_CONFIG
} from "../config/app-config.js";

export async function openResultsPopup(windowId) {
    await chrome.action.setPopup({
        popup: APP_CONFIG.POPUP_PATH
    });

    try {
        await chrome.action.openPopup({
            windowId
        });

    } finally {
        await chrome.action.setPopup({
            popup: ""
        });
    }
}