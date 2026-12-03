import httpStatus from 'http-status';
import { AppointmentStatus, PaymentStatus, Prisma, UserRole } from "@prisma/client";
import { paginationHelper } from "../../helper/paginationHelper";
import { stripe } from "../../helper/stripe";
import { prisma } from "../../shared/prisma";
import { IJWTPayload } from "../../types";
import { v4 as uuidv4 } from "uuid";
import ApiError from "../../errors/ApiError";
import { IAuthUser } from '../../interfaces/common';
import { BookingUtils } from './appointment.utils';
import { BOOKING_CONFIG } from '../../../config/booking.config';



// const createAppointment = async (user: IJWTPayload, payload: { doctorId: string, scheduleId: string }) => {
//     // Check if patient exists
//     const patientData = await prisma.patient.findUnique({
//         where: {
//             email: user.email,
//         },
//     });
//     if (!patientData) {
//         throw new Error("Patient not found");
//     }

//     // Check if doctor exists
//     const doctorData = await prisma.doctor.findUnique({
//         where: {
//             id: payload.doctorId,
//             isDeleted: false
//         },
//     });
//     if (!doctorData) {
//         throw new Error("Doctor not found");
//     }

//     // Check if schedule exists
//     const isBookedOrNot = await prisma.schedule.findFirstOrThrow({
//         where: {
//             doctorId: payload.doctorId,
//             id: payload.scheduleId,
//             isBooked: false,
//         },
//     });
//     if (isBookedOrNot.isBooked === true) {
//         throw new Error("Schedule is already booked");
//     }

//     // Create video call link
//     const videoCallLink = uuidv4();

//     const result = await prisma.$transaction(async (tnx) => {
//         const appointmentData = await tnx.appointment.create({
//             data: {
//                 patientId: patientData.id,
//                 doctorId: doctorData.id,
//                 scheduleId: payload.scheduleId,
//                 videoCallingID: videoCallLink
//             }
//         })

//         await tnx.schedule.update({
//             where: {
//                 id: payload.scheduleId
//             },
//             data: {
//                 isBooked: true
//             }
//         })
//         const transactionId = uuidv4();
//         // for strip payment
//         const paymentData = await tnx.payment.create({
//             data: {
//                 appointmentId: appointmentData.id,
//                 amount: doctorData.appointmentFee,
//                 transactionId: transactionId,

//             }
//         })


//         // strip payment integration will be here
//         const session = await stripe.checkout.sessions.create({
//             payment_method_types: ["card"],
//             mode: "payment",
//             customer_email: user.email,
//             line_items: [
//                 {
//                     price_data: {
//                         currency: "bdt",
//                         product_data: {
//                             name: `Appointment with ${doctorData.name}`,
//                         },
//                         unit_amount: doctorData.appointmentFee * 100,
//                     },
//                     quantity: 1,
//                 },
//             ],
//             metadata: {
//                 appointmentId: appointmentData.id,
//                 paymentId: paymentData.id
//             },
//             success_url: `http://localhost:3000/payment/success`,
//             cancel_url: `http://localhost:3000/payment-failed`,
//         });

//         return { paymentUrl: session.url };

//     })


//     return result;

// }

const createAppointment = async (
    user: IJWTPayload,
    payload: { doctorId: string; scheduleId: string }
) => {
    const reserveAppointment = async () => {
        return prisma.$transaction(async (tnx) => {

            // Check patient
            const patientData = await tnx.patient.findUnique({
                where: {
                    email: user.email,
                    isDeleted: false
                }
            });

            if (!patientData) {
                throw new ApiError(
                    httpStatus.NOT_FOUND,
                    "Patient not found"
                );
            }

            // Validate booking limit, cooldown and penalty
            await BookingUtils.validateBooking(
                tnx,
                patientData.id
            );

            // Check doctor
            const doctorData = await tnx.doctor.findUnique({
                where: {
                    id: payload.doctorId,
                    isDeleted: false
                }
            });

            if (!doctorData) {
                throw new ApiError(
                    httpStatus.NOT_FOUND,
                    "Doctor not found"
                );
            }

            // Reserve schedule atomically
            const scheduleData = await tnx.schedule.updateMany({
                where: {
                    id: payload.scheduleId,
                    doctorId: doctorData.id,
                    isBooked: false,
                    startDateTime: {
                        gt: new Date()
                    }
                },
                data: {
                    isBooked: true
                }
            });

            if (scheduleData.count === 0) {
                throw new ApiError(
                    httpStatus.CONFLICT,
                    "Schedule is unavailable or already booked"
                );
            }

            // Create appointment
            const appointmentData = await tnx.appointment.create({
                data: {
                    patientId: patientData.id,
                    doctorId: doctorData.id,
                    scheduleId: payload.scheduleId,
                    videoCallingID: uuidv4()
                }
            });

            // Create payment
            const paymentData = await tnx.payment.create({
                data: {
                    appointmentId: appointmentData.id,
                    amount: doctorData.appointmentFee,
                    transactionId: uuidv4(),
                    paymentGatewayData: {
                        checkoutState: "CREATING",
                        doctorName: doctorData.name,
                        customerEmail: user.email
                    }
                }
            });

            // Count unpaid appointments after creating the new appointment
            const unpaidCount = await tnx.appointment.count({
                where: {
                    patientId: patientData.id,
                    paymentStatus: PaymentStatus.Unpaid
                }
            });

            return {
                appointmentData,
                paymentData,
                doctorData,
                unpaidCount
            };

        }, {
            isolationLevel: Prisma.TransactionIsolationLevel.Serializable
        });
    };

    // Retry transaction conflicts
    const reserveWithRetry = async () => {
        for (let attempt = 1; attempt <= 3; attempt++) {
            try {
                return await reserveAppointment();
            } catch (error) {
                const isRetryable =
                    error instanceof Prisma.PrismaClientKnownRequestError &&
                    error.code === "P2034";

                if (!isRetryable || attempt === 3) {
                    throw error;
                }
            }
        }

        throw new ApiError(
            httpStatus.CONFLICT,
            "Unable to reserve appointment"
        );
    };

    const {
        appointmentData,
        paymentData,
        doctorData,
        unpaidCount
    } = await reserveWithRetry();

    try {
        // Create Stripe checkout session
        const session = await stripe.checkout.sessions.create({
            payment_method_types: ["card"],
            mode: "payment",
            customer_email: user.email,
            line_items: [
                {
                    price_data: {
                        currency: "bdt",
                        product_data: {
                            name: `Appointment with ${doctorData.name}`
                        },
                        unit_amount: Math.round(
                            paymentData.amount * 100
                        )
                    },
                    quantity: 1
                }
            ],
            metadata: {
                appointmentId: appointmentData.id,
                paymentId: paymentData.id
            },
            success_url: "http://localhost:3000/payment/success",
            cancel_url: "http://localhost:3000/payment-failed"
        }, {
            idempotencyKey: `appointment-payment-${paymentData.id}`
        });

        // Save Stripe checkout information
        const updatedPayment = await prisma.payment.updateMany({
            where: {
                id: paymentData.id,
                status: PaymentStatus.Unpaid
            },
            data: {
                paymentGatewayData: {
                    checkoutState: "OPEN",
                    stripeSessionId: session.id,
                    paymentUrl: session.url,
                    doctorName: doctorData.name,
                    customerEmail: user.email
                }
            }
        });

        if (updatedPayment.count === 0 || !session.url) {
            throw new Error("Unable to initialize checkout");
        }

        // Register final booking restriction
        BookingUtils.registerBookingRestriction(
            appointmentData.patientId,
            unpaidCount,
            appointmentData.createdAt
        );

        return {
            paymentUrl: session.url
        };

    } catch (error) {
        console.error(
            "Stripe checkout initialization failed:",
            paymentData.id,
            error instanceof Error ? error.message : error
        );

        throw new ApiError(
            httpStatus.SERVICE_UNAVAILABLE,
            "Unable to initialize payment. Please try again later."
        );
    }
};

const getBookingStatus = async (user: IJWTPayload) => {
    const patient = await prisma.patient.findUniqueOrThrow({
        where: {
            email: user.email,
            isDeleted: false
        }
    });

    const unpaidAppointments = await prisma.appointment.findMany({
        where: {
            patientId: patient.id,
            paymentStatus: PaymentStatus.Unpaid
        },
        orderBy: {
            createdAt: "asc"
        },
        select: {
            id: true,
            createdAt: true
        }
    });

    const firstUnpaidAppointment = unpaidAppointments[0];

    const bookingStatus = BookingUtils.getBookingStatus(
        patient.id,
        unpaidAppointments
    );

    return {
        ...bookingStatus,

        pendingAppointmentId:
            firstUnpaidAppointment?.id ?? null,

        paymentDeadline: firstUnpaidAppointment
            ? new Date(
                firstUnpaidAppointment.createdAt.getTime() +
                BOOKING_CONFIG.PAYMENT_TIMEOUT_MINUTES * 60 * 1000
            )
            : null
    };
};

const getMyAppointments = async (user: IJWTPayload, filters: any, options: any) => {

    const { page, limit, skip, sortBy, sortOrder } = paginationHelper.calculatePagination(options);
    const { ...filterData } = filters;

    const andConditions: Prisma.AppointmentWhereInput[] = [];

    if (user.role === UserRole.PATIENT) {
        andConditions.push({
            patient: {
                email: user.email
            }
        })
    }
    else if (user.role === UserRole.DOCTOR) {
        andConditions.push({
            doctor: {
                email: user.email
            }
        })
    }

    if (Object.keys(filterData).length > 0) {
        const filterCondition = Object.keys(filterData).map((key) => ({
            [key]: {
                equals: (filterData as any)[key]
            }
        }))
        andConditions.push(...filterCondition);
    }

    const whereCondition: Prisma.AppointmentWhereInput = andConditions.length > 0 ? { AND: andConditions } : {};

    const result = await prisma.appointment.findMany({
        where: whereCondition,
        skip,
        take: limit,
        orderBy: {
            [sortBy]: sortOrder
        },
        include: user.role === UserRole.DOCTOR ?
            {
                patient: true,
                schedule: true,
                prescription: true,
                payment: true,
                doctor: {
                    include: {
                        doctorSpecialties: {
                            include: {
                                specialities: true
                            }
                        }
                    }
                },

            } : {
                doctor: {
                    include: {
                        doctorSpecialties: {
                            include: {
                                specialities: true
                            }
                        }
                    }
                },
                schedule: true,
                review: true,
                prescription: true,
                payment: true,
                patient: true
            }
    })

    const total = await prisma.appointment.count({
        where: whereCondition
    })

    return {
        meta: {
            page, limit, total
        },
        data: result
    }

};

const getAllAppointments = async (filters: any, options: any) => {
    const { page, limit, skip, sortBy, sortOrder } = paginationHelper.calculatePagination(options);
    const { ...filterData } = filters;

    const andConditions: Prisma.AppointmentWhereInput[] = [];


    if (Object.keys(filterData).length > 0) {
        const filterCondition = Object.keys(filterData).map((key) => ({
            [key]: {
                equals: (filterData as any)[key]
            }
        }))
        andConditions.push(...filterCondition);
    }

    const whereCondition: Prisma.AppointmentWhereInput = andConditions.length > 0 ? { AND: andConditions } : {};

    const result = await prisma.appointment.findMany({
        where: whereCondition,
        skip,
        take: limit,
        orderBy: {
            [sortBy]: sortOrder
        },
        include: {
            patient: true,
            doctor: true
        },
    })

    const total = await prisma.appointment.count({
        where: whereCondition
    })

    return {
        meta: {
            page, limit, total
        },
        data: result
    }

};

const getAppointmentsById = async (id: string) => {

    const result = await prisma.appointment.findUniqueOrThrow({
        where: { id },
        include: {
            patient: true,
            doctor: true
        },
    })
    return result;
};

const updateAppointmentStatus = async (user: IJWTPayload, appointmentId: string, status: AppointmentStatus) => {

    const appointmentData = await prisma.appointment.findUnique({
        where: {
            id: appointmentId
        },
        include: {
            doctor: true
        }
    });

    if (!appointmentData) {
        throw new Error("Appointment not found");
    }

    if (user.role === UserRole.DOCTOR) {
        if (!(user.email === appointmentData.doctor.email)) {
            throw new ApiError(httpStatus.BAD_REQUEST, "You are not authorized to update this appointment");
        }

        const updatedAppointment = await prisma.appointment.update({
            where: {
                id: appointmentId
            },
            data: {
                status: status
            }
        })
        return updatedAppointment;
    }
}

const updateAppointmentVideoLink = async (user: IJWTPayload, appointmentId: string, videoCallingID: string) => {

    const appointmentData = await prisma.appointment.findUnique({
        where: { id: appointmentId },
        include: {
            doctor: true
        }
    });

    if (!appointmentData) {
        throw new Error("Appointment not found");
    }

    if (user.role === UserRole.DOCTOR) {
        if (!(user.email === appointmentData.doctor.email)) {
            throw new ApiError(httpStatus.BAD_REQUEST, "You are not authorized to update this appointment");
        }

        const updatedAppointment = await prisma.appointment.update({
            where: { id: appointmentId },
            data: {
                videoCallingID: videoCallingID
            }
        })
        return updatedAppointment;
    }
}

const cancelUnpaidAppointments = async () => {

    const twentyMinutesAgo = new Date(Date.now() - 30 * 60 * 1000);

    const result = await prisma.$transaction(async (tx) => {

        // 1. Find unpaid appointments older than 20 minutes
        const unpaidAppointments = await tx.appointment.findMany({
            where: {
                createdAt: {
                    lte: twentyMinutesAgo
                },
                payment: {
                    is: {
                        status: PaymentStatus.Unpaid
                    }
                }
            },
            select: {
                id: true,
                scheduleId: true
            }
        });

        if (unpaidAppointments.length === 0) {
            return {
                cancelledAppointments: 0,
                releasedSchedules: 0
            };
        }

        const appointmentIds = unpaidAppointments.map(appointment => appointment.id);

        const scheduleIds = unpaidAppointments.map(appointment => appointment.scheduleId);

        // 2. Delete unpaid payments
        await tx.payment.deleteMany({
            where: {
                appointmentId: { in: appointmentIds },
                status: PaymentStatus.Unpaid
            }
        });

        // 3. Delete appointments
        const deletedAppointments = await tx.appointment.deleteMany({
            where: {
                id: { in: appointmentIds }
            }
        });

        // 4. Release booked schedules
        const releasedSchedules = await tx.schedule.updateMany({
            where: {
                id: {
                    in: scheduleIds
                },
                isBooked: true
            },
            data: {
                isBooked: false
            }
        });

        return {
            cancelledAppointments: deletedAppointments.count,
            releasedSchedules: releasedSchedules.count
        };
    });

    return result;
};


const initiatePaymentForAppointment = async (appointmentId: string, user: IAuthUser) => {
    const patientData = await prisma.patient.findUniqueOrThrow({
        where: {
            email: user?.email
        }
    });

    const appointment = await prisma.appointment.findUnique({
        where: {
            id: appointmentId,
            patientId: patientData.id
        },
        include: {
            payment: true,
            doctor: true
        }
    });

    if (!appointment) {
        throw new ApiError(httpStatus.BAD_REQUEST, "Appointment not found or unauthorized");
    }

    if (appointment.paymentStatus !== PaymentStatus.Unpaid) {
        throw new ApiError(httpStatus.BAD_REQUEST, "Payment already completed for this appointment");
    }

    if (appointment.status === AppointmentStatus.CANCELLED) {
        throw new ApiError(httpStatus.BAD_REQUEST, "Cannot pay for cancelled appointment");
    }

    // Create Stripe checkout session
    const session = await stripe.checkout.sessions.create({
        payment_method_types: ["card"],
        mode: "payment",
        customer_email: user?.email || '',
        line_items: [
            {
                price_data: {
                    currency: "bdt",
                    product_data: {
                        name: `Appointment with ${appointment.doctor.name}`,
                    },
                    unit_amount: appointment.payment!.amount * 100,
                },
                quantity: 1,
            },
        ],
        metadata: {
            appointmentId: appointment.id,
            paymentId: appointment.payment!.id
        },
        success_url: `${process.env.FRONTEND_URL || 'http://localhost:3000'}/dashboard/my-appointments`,
        cancel_url: `${process.env.FRONTEND_URL || 'http://localhost:3000'}/dashboard/my-appointments`,
    });

    return { paymentUrl: session.url };
};

const JOIN_BEFORE_MINUTES = 10;
const JOIN_AFTER_END_MINUTES = 0;

const getVideoCallLink = async (user: IJWTPayload, appointmentId: string) => {
    const appointment = await prisma.appointment.findUnique({
        where: { id: appointmentId },
        include: { patient: true, doctor: true, schedule: true },
    });

    if (!appointment) {
        throw new ApiError(httpStatus.NOT_FOUND, "Appointment not found");
    }

    const isPatientOwner = user.role === UserRole.PATIENT && appointment.patient.email === user.email;

    const isDoctorOwner = user.role === UserRole.DOCTOR && appointment.doctor.email === user.email;

    if (!isPatientOwner && !isDoctorOwner) {
        throw new ApiError(httpStatus.FORBIDDEN, "You are not allowed to join this call");
    }

    if (appointment.paymentStatus !== PaymentStatus.Paid) {
        throw new ApiError(httpStatus.BAD_REQUEST, "Please complete the payment to join the call");
    }

    if (
        appointment.status === AppointmentStatus.CANCELLED ||
        appointment.status === AppointmentStatus.COMPLETED
    ) {
        throw new ApiError(httpStatus.BAD_REQUEST, "This appointment is already completed or cancelled");
    }

    if (!appointment.videoCallingID) {
        throw new ApiError(httpStatus.BAD_REQUEST, "Video call is not available for this appointment");
    }


    if (process.env.VIDEO_CALL_SKIP_TIME_CHECK !== "true") {
        const now = Date.now();
        const opensAt = appointment.schedule.startDateTime.getTime() - JOIN_BEFORE_MINUTES * 60 * 1000;
        const closesAt = appointment.schedule.endDateTime.getTime() + JOIN_AFTER_END_MINUTES * 60 * 1000;

        if (now < opensAt) {
            throw new ApiError(
                httpStatus.BAD_REQUEST,
                `The call opens ${JOIN_BEFORE_MINUTES} minutes before the appointment time`
            );
        }
        if (now > closesAt) {
            throw new ApiError(httpStatus.BAD_REQUEST, "The appointment time is over");
        }
    }


    if (isDoctorOwner && appointment.status === AppointmentStatus.SCHEDULE) {
        await prisma.appointment.update({
            where: { id: appointment.id },
            data: { status: AppointmentStatus.INPROGRESS },
        });
    }

    return { url: `https://meet.jit.si/tarevia-${appointment.videoCallingID}` };
};

const cancelAppointment = async (user: IJWTPayload, appointmentId: string) => {

    return prisma.$transaction(async (tx) => {

        // Find patient's unpaid appointment
        const appointment = await tx.appointment.findFirst({
            where: {
                id: appointmentId,
                patient: {
                    email: user.email,
                    isDeleted: false
                },
                status: AppointmentStatus.SCHEDULE,
                paymentStatus: PaymentStatus.Unpaid,
                payment: {
                    is: {
                        status: PaymentStatus.Unpaid
                    }
                },
                prescription: { is: null },
                review: { is: null }
            },
            select: {
                id: true,
                scheduleId: true
            }
        });

        if (!appointment) {
            throw new ApiError(httpStatus.NOT_FOUND, "Appointment not found or cannot be cancelled");
        }

        // Delete unpaid payment
        const deletedPayment = await tx.payment.deleteMany({
            where: {
                appointmentId: appointment.id,
                status: PaymentStatus.Unpaid
            }
        });

        if (deletedPayment.count !== 1) {
            throw new ApiError(httpStatus.CONFLICT, "Appointment payment status has changed");
        }

        // Delete appointment
        const deletedAppointment = await tx.appointment.deleteMany({
            where: {
                id: appointment.id,
                status: AppointmentStatus.SCHEDULE,
                paymentStatus: PaymentStatus.Unpaid
            }
        });

        if (deletedAppointment.count !== 1) {
            throw new ApiError(httpStatus.CONFLICT, "Unable to cancel appointment");
        }

        // Release booked schedule
        const releasedSchedule = await tx.schedule.updateMany({
            where: {
                id: appointment.scheduleId,
                isBooked: true
            },
            data: {
                isBooked: false
            }
        });

        return {
            cancelledAppointments: deletedAppointment.count,
            releasedSchedules: releasedSchedule.count
        };

    });
};

export const AppointmentService = {
    getVideoCallLink,
    createAppointment,
    cancelAppointment,
    getBookingStatus,
    getMyAppointments,
    getAllAppointments,
    getAppointmentsById,
    updateAppointmentStatus,
    updateAppointmentVideoLink,
    cancelUnpaidAppointments,
    initiatePaymentForAppointment
};