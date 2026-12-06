import { Router } from "express";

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
    analyze
);

export default router;