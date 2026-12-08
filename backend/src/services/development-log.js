export function logDevelopmentEvent(stage) {
    if (process.env.SNAPZIVEX_DEV_LOGS === "1") {
        console.debug(`[Snapzivex] ${stage}`);
    }
}
