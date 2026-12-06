import express from "express";
import helmet from "helmet";
import rateLimit from "express-rate-limit";

import {
    ENV
} from "./config/env.js";

import analysisRoutes from "./routes/analysis-routes.js";
import { requireAuthentication } from "./middleware/auth-middleware.js";

const app = express();

app.disable("x-powered-by");

app.use(helmet());

app.use(rateLimit({
    windowMs: 60 * 1000,
    limit: 10
}));

app.get("/health", requireAuthentication, (request, response) => {
    response.json({
        success: true,
        service: "Snapzivex API",
        status: "running"
    });
});

app.use("/api", analysisRoutes);

export const server = app.listen(ENV.PORT, ENV.HOST, () => {
    console.log(
        `Snapzivex API running at http://${ENV.HOST}:${server.address().port}`
    );
});
