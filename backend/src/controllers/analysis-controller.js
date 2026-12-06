import {
    analyzeText
} from "../services/ai-service.js";

export async function analyze(request, response) {
    const { text } = request.body ?? {};

    if (
        typeof text !== "string" ||
        !text.trim() ||
        text.length > 4000
    ) {
        return response.status(400).json({
            success: false,
            message: "Invalid analysis input."
        });
    }

    try {
        const results = await analyzeText(text);

        return response.json({
            success: results.some(
                result => result.state === "success"
            ),
            results
        });

    } catch (error) {
        return response.status(500).json({
            success: false,
            message: "Analysis failed."
        });
    }
}