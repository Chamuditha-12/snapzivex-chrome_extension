import express from "express";
import dotenv from "dotenv";
import helmet from "helmet";
import rateLimit from "express-rate-limit";

dotenv.config();

const app = express();

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || "127.0.0.1";

app.disable("x-powered-by");

app.use(helmet());

app.use(express.json({
    limit: "10mb"
}));

app.use(rateLimit({
    windowMs: 60 * 1000,
    limit: 20
}));

app.get("/health", (request, response) => {
    response.json({
        success: true,
        service: "Snapzivex API",
        status: "running"
    });
});

app.listen(PORT, HOST, () => {
    console.log(
        `Snapzivex API running at http://${HOST}:${PORT}`
    );
});