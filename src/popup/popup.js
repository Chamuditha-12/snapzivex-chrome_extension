import { AI_MODELS } from "../config/ai-models.js";
import { RESPONSE_STATES } from "../config/response-states.js";
import { createAICard } from "../components/ai-card/ai-card.js";
import { createScreenshotReview } from "../components/screenshot-review/screenshot-review.js";
import { createThemeToggle } from "../components/theme-toggle/theme-toggle.js";
import { getReviewScreenshot, REVIEW_ACTIONS } from "../services/pending-review-service.js";
import { getResults } from "../services/result-service.js";
import { initializeTheme } from "../services/theme-service.js";

const statusText = document.getElementById("analysis-status");
const indicator = document.querySelector(".status-indicator");

function setStatus(message, state) {
    statusText.textContent = message;
    indicator.dataset.state = state;
}

async function showResults(id) {
    const results = id ? await getResults(id) : [];
    if (results.length === 0) {
        setStatus("No analysis results", "idle");
        return;
    }

    const cards = AI_MODELS.map(model => createAICard(
        model, results.find(item => item.modelId === model.id)
    ));
    const modelList = document.getElementById("ai-models");
    modelList.replaceChildren(...cards);
    window.addEventListener("pagehide", () => {
        modelList.replaceChildren();
        setStatus("No analysis results", "idle");
    }, { once: true });
    const successful = results.filter(result => result.state === RESPONSE_STATES.SUCCESS).length;

    if (successful === results.length) {
        setStatus("Analysis complete", "success");
    } else if (results.every(result => result.state === RESPONSE_STATES.SKIPPED)) {
        setStatus("No configured model accepts screenshots", "warning");
    } else if (successful === 0) {
        setStatus("Analysis failed", "error");
    } else {
        setStatus("Analysis partially complete", "warning");
    }
}

async function showReview(id) {
    const container = document.getElementById("screenshot-review");
    const cancelAnalysis = document.getElementById("cancel-analysis");
    let panel;
    let submitting = false;
    let dismissed = false;

    async function mountPreview() {
        const screenshot = await getReviewScreenshot(id);
        if (!screenshot || dismissed) {
            return false;
        }
        panel = createScreenshotReview(
            screenshot,
            () => submit(REVIEW_ACTIONS.CONFIRM),
            () => submit(REVIEW_ACTIONS.CANCEL)
        );
        container.replaceChildren(panel);
        return true;
    }

    function releasePreview() {
        if (panel) {
            panel.querySelector("img").removeAttribute("src");
            panel.remove();
            panel = undefined;
        }
    }

    function dismiss() {
        dismissed = true;
        releasePreview();
        cancelAnalysis.hidden = true;
        cancelAnalysis.removeEventListener("click", requestCancellation);
        chrome.runtime.onMessage.removeListener(onReviewExpired);
        window.removeEventListener("pagehide", onPageHide);
    }

    function onReviewExpired(message, sender) {
        if (!submitting && sender.id === chrome.runtime.id &&
            message?.action === REVIEW_ACTIONS.EXPIRED && message.id === id) {
            dismiss();
            setStatus("Review expired. Capture the tab again to continue.", "idle");
        }
    }

    function onPageHide() {
        dismiss();
        if (!submitting) {
            chrome.runtime.sendMessage({ action: REVIEW_ACTIONS.CANCEL, id }).catch(() => {});
        }
    }

    async function requestCancellation() {
        cancelAnalysis.disabled = true;
        try {
            const result = await chrome.runtime.sendMessage({ action: REVIEW_ACTIONS.CANCEL, id });
            if (result?.status === "cancelled" && !cancelAnalysis.hidden) {
                setStatus("Cancelling analysis…", "idle");
                return;
            }
        } catch {
            // Allow the user to try again if processing has not finished.
        }
        cancelAnalysis.disabled = false;
    }

    async function submit(action) {
        if (submitting) {
            return;
        }
        submitting = true;
        releasePreview();
        const confirmed = action === REVIEW_ACTIONS.CONFIRM;
        cancelAnalysis.hidden = !confirmed;
        cancelAnalysis.disabled = false;
        if (confirmed) {
            cancelAnalysis.focus();
        }
        setStatus(confirmed ? "Analyzing screenshot…" : "Discarding screenshot…", "idle");

        try {
            const result = await chrome.runtime.sendMessage({ action, id });
            if (result?.status === "busy" && await mountPreview()) {
                submitting = false;
                cancelAnalysis.hidden = true;
                setStatus("Snapzivex is busy. Try again in a moment.", "warning");
                return;
            }

            dismiss();
            switch (result?.status) {
                case "complete":
                    setStatus("Results opened in Snapzivex.", "success");
                    break;
                case "cancelled":
                    setStatus(confirmed ? "Analysis cancelled." : "Screenshot discarded.", "idle");
                    break;
                case "busy":
                case "expired":
                    setStatus("Review expired. Capture the tab again to continue.", "idle");
                    break;
                default:
                    setStatus("Unable to finish screenshot analysis.", "error");
            }
        } catch {
            dismiss();
            setStatus("Unable to finish screenshot review.", "error");
        }
    }

    chrome.runtime.onMessage.addListener(onReviewExpired);
    window.addEventListener("pagehide", onPageHide, { once: true });
    if (!await mountPreview()) {
        dismiss();
        setStatus("Review expired. Capture the tab again to continue.", "idle");
        return;
    }
    cancelAnalysis.addEventListener("click", requestCancellation);
    setStatus("Review before sharing", "idle");
}

async function initializePopup() {
    initializeTheme();
    document.getElementById("theme-toggle-container").replaceChildren(createThemeToggle());

    const params = new URLSearchParams(location.search);
    const id = params.get("review");
    document.body.classList.toggle("popup-tab", Boolean(id) || params.get("view") === "tab");
    if (id) {
        await showReview(id);
    } else {
        await showResults(params.get("results"));
    }
}

initializePopup().catch(() => setStatus("Unable to open Snapzivex.", "error"));
