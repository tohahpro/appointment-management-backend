import { AI_ANALYSIS_STATUS } from "./aiRecommendation.constant";

export type TAIAnalysisStatus =
    typeof AI_ANALYSIS_STATUS[number];

export type TRecommendationStatus =
    | "SUCCESS"
    | "URGENT"
    | "NEEDS_MORE_INFORMATION"
    | "NO_DOCTOR_FOUND"
    | "AI_UNAVAILABLE";

export interface IAISymptomInput {
    symptoms: string;
}

export interface IAISpecialty {
    id: string;
    title: string;
}

export interface IAISymptomAnalysis {
    symptoms: string[];
    recommendedSpecialtyIds: string[];
    status: TAIAnalysisStatus;
}