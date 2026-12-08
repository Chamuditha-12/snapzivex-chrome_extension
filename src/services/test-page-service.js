// This function runs in the active tab's isolated world and returns only a boolean.
function canCapturePage(expectedUrl) {
    if (location.href !== expectedUrl || document.visibilityState !== "visible" ||
        document.contentType !== "text/html") {
        return false;
    }
    // The LMS shares its origin with account pages and student records.
    if (location.origin === "https://ugvle.ucsc.cmb.ac.lk" &&
        /^\/+(?:admin|auth|grade|login|message|report|user|userpix|mod\/attendance|mod\/assign)(?:\/|$)/i
            .test(decodeURIComponent(location.pathname))) {
        return false;
    }
    const sensitiveContent = [
        "iframe", "frame", "object", "embed", "textarea", "[contenteditable]",
        "input:not([type=button]):not([type=submit]):not([type=reset]):not([type=hidden])"
    ].join(",");
    return !document.querySelector(sensitiveContent);
}

export async function getSafeDocumentId(tab) {
    const [current] = await chrome.tabs.query({ active: true, windowId: tab.windowId });
    if (current?.id !== tab.id || current.url !== tab.url || current.incognito) {
        return null;
    }
    try {
        const [inspection] = await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            func: canCapturePage,
            args: [tab.url]
        });
        return inspection?.result === true ? inspection.documentId : null;
    } catch {
        return null;
    }
}
