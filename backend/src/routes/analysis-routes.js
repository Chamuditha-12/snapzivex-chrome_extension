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

router.post(
    "/analyze",
    requireAuthentication,
    json({ limit: "6mb" }),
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
