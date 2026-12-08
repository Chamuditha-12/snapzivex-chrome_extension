// This runs in the tab's isolated world and returns only a fixed status code.
function inspectPage(expectedUrl) {
    if (location.href !== expectedUrl || document.visibilityState !== "visible") {
        return "changed";
    }
    if (document.contentType !== "text/html") return "unsupported";
    // The LMS shares its origin with account pages and student records.
    if (location.origin === "https://ugvle.ucsc.cmb.ac.lk" &&
        /^\/+(?:admin|auth|grade|login|message|report|user|userpix|mod\/attendance|mod\/assign)(?:\/|$)/i
            .test(decodeURIComponent(location.pathname))) {
        return "private";
    }
    const sensitiveContent = [
        "iframe", "frame", "object", "embed", "textarea", "[contenteditable]",
        "input:not([type=button]):not([type=submit]):not([type=reset]):not([type=hidden])"
    ].join(",");
    return document.querySelector(sensitiveContent) ? "sensitive" : "eligible";
}

const blockedMessages = {
    changed: "The practice page moved or is no longer visible. Return to it and try again.",
    unsupported: "Open an HTML practice page. PDF and other document viewers are blocked.",
    private: "This LMS section may contain private information. Open a synthetic practice page.",
    sensitive: "This page has editable fields or embedded content. Open a plain synthetic practice page."
};

export async function inspectActiveTab(tab) {
    try {
        const [current] = await chrome.tabs.query({ active: true, windowId: tab.windowId });
        if (current?.id !== tab.id || current.url !== tab.url || current.incognito) {
            return { notice: blockedMessages.changed, code: "changed" };
        }
        const [inspection] = await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            func: inspectPage,
            args: [tab.url]
        });
        if (inspection?.result === "eligible" && inspection.documentId) {
            return { documentId: inspection.documentId };
        }
        if (Object.hasOwn(blockedMessages, inspection?.result)) {
            return { notice: blockedMessages[inspection.result], code: inspection.result };
        }
    } catch {
        // Restricted or unloaded pages cannot be inspected safely.
    }
    return { notice: "Chrome could not inspect this page. Open a visible practice page and try again.", code: "inspect" };
}
