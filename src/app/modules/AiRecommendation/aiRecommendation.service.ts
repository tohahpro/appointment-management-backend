import { UserStatus } from "@prisma/client";
import httpStatus from "http-status";
import ApiError from "../../errors/ApiError";
import { prisma } from "../../shared/prisma";

import {
    IAISymptomInput,
    IAISymptomAnalysis,
    IAISpecialty,
    TRecommendationStatus
} from "./aiRecommendation.interface";

import {
    AI_DISCLAIMER,
    MAX_RECOMMENDED_DOCTORS
} from "./aiRecommendation.constant";

import {
    getSymptomAnalysisPrompt,
    getSymptomResponseSchema
} from "./aiRecommendation.prompt";

import { hasEmergencyWarning } from "./aiRecommendation.safety";
import { AIRecommendationValidation } from "./aiRecommendation.validation";
import { getGroqClient } from "../../helper/groq";
import config from "../../../config";

// Get all specialties dynamically from database
const getAllSpecialties = async (): Promise<IAISpecialty[]> => {
    return await prisma.specialties.findMany({
        select: {
            id: true,
            title: true
        },
        orderBy: {
            title: "asc"
        }
    });
};

// Analyze symptoms using Groq AI
const analyzeSymptoms = async (
    symptoms: string,
    specialties: IAISpecialty[]
): Promise<IAISymptomAnalysis> => {

    const groq = getGroqClient();

    const response = await groq.chat.completions.create({
        model: config.groq.model ?? "openai/gpt-oss-20b",

        messages: [
            {
                role: "system",
                content: getSymptomAnalysisPrompt(specialties)
            },
            {
                role: "user",
                content: symptoms
            }
        ],

        reasoning_effort: "low",
        temperature: 0.1,
        max_completion_tokens: 1024,

        response_format: {
            type: "json_schema",
            json_schema: {
                name: "symptom_analysis",
                strict: true,
                schema: getSymptomResponseSchema(specialties)
            }
        }
    });

    const choice = response.choices[0];
    const content = choice?.message?.content;

    if (!content || choice.finish_reason !== "stop") {
        throw new Error("Incomplete AI response");
    }

    const parsedResponse = JSON.parse(content);

    return AIRecommendationValidation.aiResponse.parse(
        parsedResponse
    );
};

// Find doctors using recommended specialty IDs
const findMatchingDoctors = async (
    specialtyIds: string[]
) => {

    if (!specialtyIds.length) return [];

    const doctors = await prisma.doctor.findMany({
        where: {
            isDeleted: false,

            user: {
                status: UserStatus.ACTIVE
            },

            doctorSpecialties: {
                some: {
                    specialitiesId: {
                        in: specialtyIds
                    }
                }
            }
        },

        select: {
            id: true,
            name: true,
            profilePhoto: true,
            designation: true,
            qualification: true,
            experience: true,
            currentWorkingPlace: true,
            appointmentFee: true,
            averageRating: true,

            doctorSpecialties: {
                select: {
                    specialities: {
                        select: {
                            id: true,
                            title: true
                        }
                    }
                }
            },

            schedule: {
                where: {
                    isBooked: false,
                    startDateTime: {
                        gt: new Date()
                    }
                },

                orderBy: {
                    startDateTime: "asc"
                },

                take: 1,

                select: {
                    id: true,
                    startDateTime: true,
                    endDateTime: true
                }
            },

            _count: {
                select: {
                    reviews: true
                }
            }
        },

        orderBy: [
            { averageRating: "desc" },
            { experience: "desc" },
            { id: "asc" }
        ],

        take: MAX_RECOMMENDED_DOCTORS
    });

    return doctors.map(doctor => {
        const { schedule, _count, ...doctorData } = doctor;

        return {
            ...doctorData,
            totalReviews: _count.reviews,
            isAvailable: schedule.length > 0,
            nextAvailableSchedule: schedule[0] || null
        };
    });
};

// Generate empty recommendation result
const emptyResult = (
    status: TRecommendationStatus,
    message: string,
    detectedSymptoms: string[] = [],
    recommendedSpecialties: string[] = []
) => ({
    status,
    message,
    detectedSymptoms,
    recommendedSpecialties,
    totalDoctors: 0,
    doctors: [],
    disclaimer: AI_DISCLAIMER
});

// Emergency response
const urgentResult = () => emptyResult(
    "URGENT",
    "Your symptoms may require immediate medical attention. Please seek emergency medical care instead of waiting for an appointment."
);

// Main AI recommendation service
const suggestDoctors = async (
    payload: IAISymptomInput
) => {

    if (
        !config.groq.enabled ||
        !["development", "test"].includes(
            config.node_env || ""
        )
    ) {
        throw new ApiError(
            httpStatus.SERVICE_UNAVAILABLE,
            "AI doctor recommendation is currently unavailable."
        );
    }

    const symptoms = payload.symptoms.trim();

    // Step 1: Preliminary emergency check
    if (hasEmergencyWarning(symptoms)) {
        return urgentResult();
    }

    // Step 2: Fetch dynamic specialties
    const specialties = await getAllSpecialties();

    // Step 3: Analyze symptoms using AI
    let analysis: IAISymptomAnalysis;

    try {
        analysis = await analyzeSymptoms(
            symptoms,
            specialties
        );
    } catch {
        return emptyResult(
            "AI_UNAVAILABLE",
            "AI recommendation is temporarily unavailable. Please use the manual doctor search."
        );
    }

    // Step 4: Check AI emergency warning
    if (analysis.status === "POSSIBLE_URGENT") {
        return urgentResult();
    }

    // Step 5: Validate detected symptoms
    if (
        analysis.status === "UNCLEAR" ||
        !analysis.symptoms.length
    ) {
        return emptyResult(
            "NEEDS_MORE_INFORMATION",
            "Please describe your current symptoms in more detail."
        );
    }

    // Step 6: Remove duplicate symptoms
    const detectedSymptoms = [
        ...new Set(
            analysis.symptoms.map(symptom =>
                symptom.trim().toLowerCase()
            )
        )
    ];

    // Step 7: Validate recommended specialty IDs
    const specialtyMap = new Map(
        specialties.map(specialty => [
            specialty.id,
            specialty.title
        ])
    );

    const recommendedIds = [
        ...new Set(analysis.recommendedSpecialtyIds)
    ];

    const hasInvalidSpecialty = recommendedIds.some(
        id => !specialtyMap.has(id)
    );

    if (hasInvalidSpecialty) {
        return emptyResult(
            "AI_UNAVAILABLE",
            "The recommendation could not be validated. Please use the manual doctor search.",
            detectedSymptoms
        );
    }

    // Step 8: Get actual specialty titles
    const recommendedSpecialties = specialties
        .filter(specialty =>
            recommendedIds.includes(specialty.id)
        )
        .map(specialty => specialty.title);

    // Step 9: Handle no suitable specialty
    if (!recommendedIds.length) {
        return emptyResult(
            "NO_DOCTOR_FOUND",
            "No suitable specialty was found. Please use the manual doctor search.",
            detectedSymptoms
        );
    }

    // Step 10: Find matching doctors
    const doctors = await findMatchingDoctors(
        recommendedIds
    );

    if (!doctors.length) {
        return emptyResult(
            "NO_DOCTOR_FOUND",
            "No matching doctors are currently available.",
            detectedSymptoms,
            recommendedSpecialties
        );
    }

    // Step 11: Return final recommendation
    return {
        status: "SUCCESS" as const,
        message: "Matching doctors found successfully",
        detectedSymptoms,
        recommendedSpecialties,
        totalDoctors: doctors.length,
        doctors,
        disclaimer: AI_DISCLAIMER
    };
};

export const AIRecommendationService = {
    suggestDoctors
};