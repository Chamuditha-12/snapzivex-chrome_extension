import express from "express";
import helmet from "helmet";
import rateLimit from "express-rate-limit";

import {
    ENV
} from "./config/env.js";

import analysisRoutes, { startAnalysisTrace } from "./routes/analysis-routes.js";
import { requireAuthentication } from "./middleware/auth-middleware.js";

const app = express();

app.disable("x-powered-by");

app.use(helmet());
app.post("/api/analyze", startAnalysisTrace);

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

if (import.meta.main && !/^[a-f0-9]{64}$/i.test(ENV.BACKEND_ACCESS_TOKEN)) {
    console.error("Set BACKEND_ACCESS_TOKEN to 64 hexadecimal characters in backend/.env.");
    process.exit(1);
}

export const server = app.listen(ENV.PORT, ENV.HOST, error => {
    if (error) {
        console.error(error.code === "EADDRINUSE"
            ? `Snapzivex API could not start because port ${ENV.PORT} is already in use.`
            : "Snapzivex API could not listen. Check HOST and PORT.");
        process.exitCode = 1;
        return;
    }
    console.log(
        `Snapzivex API running at http://${ENV.HOST}:${server.address().port}`
    );
});

if (import.meta.main) {
    const shutdown = () => {
        const deadline = setTimeout(() => server.closeAllConnections(), ENV.REQUEST_TIMEOUT + 1000);
        deadline.unref();
        server.close(() => clearTimeout(deadline));
    };
    process.once("SIGINT", shutdown);
    process.once("SIGTERM", shutdown);
}
