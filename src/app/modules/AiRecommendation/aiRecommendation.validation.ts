import { z } from "zod";
import {
    AI_ANALYSIS_STATUS,
    MAX_SYMPTOM_LENGTH,
    MAX_DETECTED_SYMPTOMS,
    MAX_RECOMMENDED_SPECIALTIES
} from "./aiRecommendation.constant";

const suggestDoctors = z.object({
    symptoms: z.string()
        .trim()
        .min(5, "Please describe your symptoms")
        .max(
            MAX_SYMPTOM_LENGTH,
            `Symptoms cannot exceed ${MAX_SYMPTOM_LENGTH} characters`
        )
}).strict();

const aiResponse = z.object({
    symptoms: z.array(
        z.string().trim().min(1).max(100)
    ).max(MAX_DETECTED_SYMPTOMS),

    recommendedSpecialtyIds: z.array(
        z.string().min(1)
    ).max(MAX_RECOMMENDED_SPECIALTIES),

    status: z.enum(AI_ANALYSIS_STATUS)
}).strict();

export const AIRecommendationValidation = {
    suggestDoctors,
    aiResponse
};