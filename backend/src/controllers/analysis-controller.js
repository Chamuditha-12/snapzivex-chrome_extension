import { SCREENSHOT_PROMPT } from "../config/analysis-config.js";
import { ENV } from "../config/env.js";
import { analyzeInput } from "../services/ai-service.js";
import { logDevelopmentEvent } from "../services/development-log.js";
import { parseScreenshot } from "../services/screenshot-input.js";

export async function analyze(request, response) {
    const { text, screenshot } = request.body ?? {};
    const image = screenshot === undefined ? null : parseScreenshot(screenshot);
    const valid = screenshot === undefined
        ? typeof text === "string" && text.trim() && text.length <= 4000
        : Boolean(image) && text === undefined;
    const trace = response.locals.analysis;
    trace.inputChecked = true;
    logDevelopmentEvent(trace.requestId, "BACKEND_REQUEST_RECEIVED", trace.startedAt,
        valid ? undefined : { code: "invalidInput", httpStatus: 400 });

    if (!valid) {
        return response.status(400).json({
            success: false,
            message: "Invalid analysis input."
        });
    }

    const client = new AbortController();
    const signal = AbortSignal.any([client.signal, AbortSignal.timeout(ENV.REQUEST_TIMEOUT)]);
    const abortProviderCalls = () => {
        if (!response.writableEnded) {
            client.abort();
        }
    };
    response.once("close", abortProviderCalls);

    try {
        const results = await analyzeInput(image ? SCREENSHOT_PROMPT : text, image, signal, trace.requestId);
        if (response.destroyed) {
            return;
        }
        return response.json({
            success: results.some(result => result.state === "success"),
            results
        });
    } catch {
        if (response.destroyed) {
            return;
        }
        return response.status(500).json({
            success: false,
            message: "Analysis failed."
        });
    } finally {
        response.off("close", abortProviderCalls);
    }
}
