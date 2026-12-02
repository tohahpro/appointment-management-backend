import express from 'express';
import { userRoutes } from '../modules/user/user.routes';
import { AuthRoutes } from '../modules/auth/auth.route';
import { SpecialtiesRoutes } from '../modules/specialties/specialties.routes';
import { DoctorRoutes } from '../modules/doctor/doctor.routes';
import { PatientRoutes } from '../modules/patient/patient.routes';
import { DoctorScheduleRoutes } from '../modules/doctorSchedule/doctorSchedule.route';
import { AppointmentRoutes } from '../modules/appointment/appointment.routes';
import { ReviewRoutes } from '../modules/review/review.routes';
import { PrescriptionRoutes } from '../modules/prescription/prescription.routes';
import { MetaRoutes } from '../modules/meta/meta.routes';
import { AIRecommendationRoutes } from '../modules/AiRecommendation/aiRecommendation.routes';


const router = express.Router();

const moduleRoutes = [
    {
        path: '/users',
        route: userRoutes
    },
    {
        path: '/auth',
        route: AuthRoutes
    },
    {
        path: '/doctor',
        route: DoctorRoutes
    },
    {
        path: '/doctor-schedule',
        route: DoctorScheduleRoutes
    },
    {
        path: '/patient',
        route: PatientRoutes
    },
    {
        path: '/speciality',
        route: SpecialtiesRoutes
    },
    {
        path: '/appointment',
        route: AppointmentRoutes
    },
    {
        path: '/review',
        route: ReviewRoutes
    },
    {
        path: '/prescription',
        route: PrescriptionRoutes
    },
    {
        path: '/meta',
        route: MetaRoutes
    },
    {
        path: '/ai-recommendation',
        route: AIRecommendationRoutes
    },
];

moduleRoutes.forEach(route => router.use(route.path, route.route))

export default router;