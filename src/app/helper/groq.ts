import Groq from "groq-sdk";
import config from "../../config";

let groq: Groq | undefined;

export const getGroqClient = (): Groq => {
    if (!config.groq.api_key) {
        throw new Error("GROQ_API_KEY is not configured");
    }

    if (!groq) {
        groq = new Groq({
            apiKey: config.groq.api_key,
            timeout: 8000,
            maxRetries: 0
        });
    }

    return groq;
};