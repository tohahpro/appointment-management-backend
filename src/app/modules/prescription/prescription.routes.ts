import { UserRole } from "@prisma/client";
import auth from "../../middlewares/auth";
import { PrescriptionController } from "./prescription.controller";


const router = require('express').Router();

router.post('/',auth(UserRole.DOCTOR), PrescriptionController.createPrescription);
router.get('/',auth(UserRole.PATIENT, UserRole.DOCTOR), PrescriptionController.getPrescriptions);


export const PrescriptionRoutes = router;