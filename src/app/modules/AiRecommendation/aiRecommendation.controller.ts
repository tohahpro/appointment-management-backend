import httpStatus from "http-status";

import catchAsync from "../../shared/catchAsync";
import sendResponse from "../../shared/sendResponse";
import ApiError from "../../errors/ApiError";

import {
    AIRecommendationService
} from "./aiRecommendation.service";

import {
    AIRecommendationValidation
} from "./aiRecommendation.validation";

const suggestDoctors = catchAsync(async (req, res) => {

    res.setHeader("Cache-Control", "no-store");

    const validation = AIRecommendationValidation
        .suggestDoctors
        .safeParse(req.body);

    if (!validation.success) {
        throw new ApiError(
            httpStatus.BAD_REQUEST,
            validation.error.issues[0]?.message ||
            "Invalid symptoms"
        );
    }

    const result = await AIRecommendationService.suggestDoctors(
        validation.data
    );

    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: result.message,
        data: result
    });
});

export const AIRecommendationController = {
    suggestDoctors
};