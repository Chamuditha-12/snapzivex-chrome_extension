import { json, Router } from "express";

import {
    analyze
} from "../controllers/analysis-controller.js";

import {
    requireAuthentication
} from "../middleware/auth-middleware.js";

const router = Router();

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
