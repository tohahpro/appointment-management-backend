import express from "express";
import rateLimit from "express-rate-limit";
import { UserRole } from "@prisma/client";

import auth from "../../middlewares/auth";

import {
    AIRecommendationController
} from "./aiRecommendation.controller";

const router = express.Router();

const aiRecommendationLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 5,
    standardHeaders: true,
    legacyHeaders: false,

    message: {
        success: false,
        message: "Too many AI requests. Please try again after one minute."
    }
});

router.post(
    "/suggest-doctors",
    auth(UserRole.PATIENT, UserRole.DOCTOR, UserRole.ADMIN),
    aiRecommendationLimiter,
    AIRecommendationController.suggestDoctors
);

export const AIRecommendationRoutes = router;