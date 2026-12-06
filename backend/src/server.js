import express from "express";
import helmet from "helmet";
import rateLimit from "express-rate-limit";

import {
    ENV
} from "./config/env.js";

import analysisRoutes from "./routes/analysis-routes.js";

const app = express();

app.disable("x-powered-by");

app.use(helmet());

app.use(express.json({
    limit: "32kb"
}));

app.use(rateLimit({
    windowMs: 60 * 1000,
    limit: 10
}));

app.get("/health", (request, response) => {
    response.json({
        success: true,
        service: "Snapzivex API",
        status: "running"
    });
});

app.use("/api", analysisRoutes);

app.listen(ENV.PORT, ENV.HOST, () => {
    console.log(
        `Snapzivex API running at http://${ENV.HOST}:${ENV.PORT}`
    );
});