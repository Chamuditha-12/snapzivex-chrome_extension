import { timingSafeEqual } from "node:crypto";
import { ENV } from "../config/env.js";

export function requireAuthentication(req, res, next) {
    res.set("Cache-Control", "no-store");
    const expected = Buffer.from(
        ENV.BACKEND_ACCESS_TOKEN || ""
    );

    const received = Buffer.from(
        req.get("X-Access-Token") || ""
    );

    if (
        expected.length === 0 ||
        expected.length !== received.length ||
        !timingSafeEqual(expected, received)
    ) {
        return res.status(401).json({
            success: false,
            message: "Unauthorized request."
        });
    }

    next();
}
