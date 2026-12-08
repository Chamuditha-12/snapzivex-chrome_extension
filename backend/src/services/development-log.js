import { recordStage } from "../../../src/utils/diagnostics.js";

export function logDevelopmentEvent(requestId, stage, startedAt, details) {
    if (process.env.SNAPZIVEX_DEV_LOGS === "1") {
        recordStage(requestId, stage, startedAt, details);
    }
}
