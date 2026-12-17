import { json, Router } from "express";
import { logDevelopmentEvent } from "../services/development-log.js";
import { isDiagnosticId, REQUEST_ID_HEADER } from "../../../src/utils/diagnostics.js";

import {
    analyze
} from "../controllers/analysis-controller.js";

import {
    requireAuthentication
} from "../middleware/auth-middleware.js";

const router = Router();
const recentIds = new Map();
const replayWindowMs = 60_000;

export function startAnalysisTrace(request, response, next) {
    const suppliedId = request.get(REQUEST_ID_HEADER);
    const requestId = isDiagnosticId(suppliedId) ? suppliedId : crypto.randomUUID();
    const startedAt = Date.now();
    response.locals.analysis = { requestId, startedAt };
    response.once("finish", () => {
        if (!response.locals.analysis.inputChecked) {
            logDevelopmentEvent(requestId, "BACKEND_REQUEST_RECEIVED", startedAt, {
                code: "backendRejected", httpStatus: response.statusCode
            });
        }
    });
    next();
}

function rejectDuplicate(request, response, next) {
    const id = request.get(REQUEST_ID_HEADER)?.toLowerCase();
    if (!isDiagnosticId(id)) return next();

    const now = Date.now();
    for (const [previous, expires] of recentIds) {
        if (expires > now) break;
        recentIds.delete(previous);
    }
    if (recentIds.has(id)) {
        return response.status(409).json({ success: false, message: "Analysis request already received." });
    }
    if (recentIds.size >= 256) {
        return response.status(429).json({ success: false, message: "Too many recent analysis requests." });
    }
    recentIds.set(id, now + replayWindowMs);
    next();
}

router.post(
    "/analyze",
    requireAuthentication,
    rejectDuplicate,
    json({ limit: "6mb", inflate: false }),
    analyze
);

router.use((error, request, response, next) => {
    if (response.headersSent) {
        return next(error);
    }

    const status = [400, 413, 415].includes(error.status)
        ? error.status
        : 500;
    return response.status(status).json({
        success: false,
        message: status === 413
            ? "Screenshot is too large."
            : "Unable to read analysis request."
    });
});

export default router;
