import * as fs from "node:fs";
import * as path from "node:path";
import httpStatus from "http-status";
import { PaymentStatus, Prisma } from "@prisma/client";
import ApiError from "../../errors/ApiError";
import { BOOKING_CONFIG } from "../../../config/booking.config";

interface IBookingRecord {
    failedAttempts: Map<string, number>;
    blockedUntil: number;
    finalBlockedUntil: number;
    resetBefore: number;
}

interface IStoredBookingRecord {
    failedAttempts: [string, number][];
    blockedUntil: number;
    finalBlockedUntil: number;
    resetBefore: number;
}

interface IUnpaidAppointment {
    id: string;
    createdAt: Date;
}

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;

const STORAGE_DIRECTORY = path.join(process.cwd(), "storage");
const STORAGE_FILE = path.join(
    STORAGE_DIRECTORY,
    "booking-penalties.json"
);

// Load booking history from local storage
const loadBookingRecords = (): Map<string, IBookingRecord> => {
    try {
        const file = fs.readFileSync(STORAGE_FILE, "utf-8");

        const records = JSON.parse(file) as [
            string,
            IStoredBookingRecord
        ][];

        return new Map(
            records.map(([patientId, record]) => [
                patientId,
                {
                    failedAttempts: new Map(record.failedAttempts),
                    blockedUntil: record.blockedUntil,
                    finalBlockedUntil: record.finalBlockedUntil,
                    resetBefore: record.resetBefore
                }
            ])
        );
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") {
            return new Map<string, IBookingRecord>();
        }

        throw error;
    }
};

const bookingRecords = loadBookingRecords();

// Save booking history to local storage
const saveBookingRecords = (
    records: Map<string, IBookingRecord>
) => {
    fs.mkdirSync(STORAGE_DIRECTORY, { recursive: true });

    const storedRecords = Array.from(records.entries()).map(
        ([patientId, record]) => [
            patientId,
            {
                failedAttempts: Array.from(
                    record.failedAttempts.entries()
                ),
                blockedUntil: record.blockedUntil,
                finalBlockedUntil: record.finalBlockedUntil,
                resetBefore: record.resetBefore
            }
        ]
    );

    const tempFile = `${STORAGE_FILE}.${process.pid}.tmp`;

    fs.writeFileSync(
        tempFile,
        JSON.stringify(storedRecords, null, 2),
        "utf-8"
    );

    fs.renameSync(tempFile, STORAGE_FILE);
};

// Save individual patient booking record
const saveBookingRecord = (
    patientId: string,
    record: IBookingRecord
) => {
    const updatedRecords = new Map(bookingRecords);

    updatedRecords.set(patientId, record);

    saveBookingRecords(updatedRecords);

    bookingRecords.set(patientId, record);
};

// Get restriction duration
const getPenaltyDuration = (attempts: number): number => {
    const { PENALTY_MINUTES } = BOOKING_CONFIG;

    if (attempts >= BOOKING_CONFIG.MAX_FAILED_ATTEMPTS) {
        return PENALTY_MINUTES.FINAL;
    }

    if (attempts === 3) return PENALTY_MINUTES.THIRD;
    if (attempts === 2) return PENALTY_MINUTES.SECOND;
    if (attempts === 1) return PENALTY_MINUTES.FIRST;

    return 0;
};

// Get patient booking history
const getBookingRecord = (
    patientId: string
): IBookingRecord => {
    const now = Date.now();
    const existingRecord = bookingRecords.get(patientId);

    const record: IBookingRecord = existingRecord
        ? {
            ...existingRecord,
            failedAttempts: new Map(existingRecord.failedAttempts)
        }
        : {
            failedAttempts: new Map<string, number>(),
            blockedUntil: 0,
            finalBlockedUntil: 0,
            resetBefore: 0
        };

    const windowStart =
        now - BOOKING_CONFIG.ATTEMPT_WINDOW_HOURS * HOUR_MS;

    let hasChanges = false;

    // Remove old failed attempts
    for (const [appointmentId, failedAt] of record.failedAttempts) {
        if (failedAt <= windowStart) {
            record.failedAttempts.delete(appointmentId);
            hasChanges = true;
        }
    }

    // Remove expired temporary restriction
    if (record.blockedUntil > 0 && record.blockedUntil <= now) {
        record.blockedUntil = 0;
        hasChanges = true;
    }

    // Reset history after final restriction ends
    if (
        record.finalBlockedUntil > 0 &&
        record.finalBlockedUntil <= now
    ) {
        record.resetBefore = record.finalBlockedUntil;
        record.finalBlockedUntil = 0;
        record.blockedUntil = 0;
        record.failedAttempts.clear();

        hasChanges = true;
    }

    if (hasChanges) {
        saveBookingRecord(patientId, record);
    }

    return record;
};

// Calculate available booking capacity
const getAvailableBookingSlots = (
    unpaidCount: number,
    failedAttempts: number
): number => {
    return Math.max(
        0,
        Math.min(
            BOOKING_CONFIG.MAX_ACTIVE_UNPAID - unpaidCount,
            BOOKING_CONFIG.MAX_FAILED_ATTEMPTS -
                failedAttempts -
                unpaidCount
        )
    );
};

// Calculate cooldown from latest unpaid appointment
const getBookingCooldown = (
    unpaidAppointments: IUnpaidAppointment[],
    failedAttempts: number
): number => {
    if (!unpaidAppointments.length) return 0;

    const latestBookingTime = Math.max(
        ...unpaidAppointments.map(
            appointment => appointment.createdAt.getTime()
        )
    );

    const totalAttempts =
        unpaidAppointments.length + failedAttempts;

    const cooldownMinutes = getPenaltyDuration(totalAttempts);

    return latestBookingTime + cooldownMinutes * MINUTE_MS;
};

// Register final 24-hour booking restriction
const registerBookingRestriction = (
    patientId: string,
    unpaidCount: number,
    createdAt: Date
) => {
    const record = getBookingRecord(patientId);
    const now = Date.now();

    const totalAttempts =
        unpaidCount + record.failedAttempts.size;

    // Do not restart an active final restriction
    if (record.finalBlockedUntil > now) return;

    if (totalAttempts >= BOOKING_CONFIG.MAX_FAILED_ATTEMPTS) {
        const finalBlockedUntil =
            createdAt.getTime() +
            BOOKING_CONFIG.PENALTY_MINUTES.FINAL * MINUTE_MS;

        if (finalBlockedUntil <= now) return;

        record.finalBlockedUntil = finalBlockedUntil;

        saveBookingRecord(patientId, record);

        console.log("Final Booking Restriction Applied:", {
            patientId,
            unpaidCount,
            failedAttempts: record.failedAttempts.size,
            blockedUntil: new Date(record.finalBlockedUntil)
        });
    }
};

// Get patient booking status
const getBookingStatus = (
    patientId: string,
    unpaidAppointments: IUnpaidAppointment[]
) => {
    const record = getBookingRecord(patientId);
    const now = Date.now();

    const failedAttempts = record.failedAttempts.size;
    const unpaidCount = unpaidAppointments.length;

    // Prevent duplicate counting during appointment cleanup
    const countedUnpaidAppointments = unpaidAppointments.filter(
        appointment => !record.failedAttempts.has(appointment.id)
    );

    const cooldownUntil = getBookingCooldown(
        countedUnpaidAppointments,
        failedAttempts
    );

    const isFinalBlocked = record.finalBlockedUntil > now;

    // Preserve final restriction independently of unpaid count
    const blockedUntil = isFinalBlocked
        ? record.finalBlockedUntil
        : Math.max(record.blockedUntil, cooldownUntil);

    const isBlocked = blockedUntil > now;

    const restrictionReason = !isBlocked
        ? null
        : isFinalBlocked
            ? "BOOKING_COOLDOWN"
            : record.blockedUntil >= cooldownUntil
                ? "PAYMENT_PENALTY"
                : "BOOKING_COOLDOWN";

    const remainingAttempts = isFinalBlocked
        ? 0
        : Math.max(
            0,
            BOOKING_CONFIG.MAX_FAILED_ATTEMPTS - failedAttempts
        );

    const availableBookingSlots = isBlocked
        ? 0
        : Math.max(
            0,
            Math.min(
                BOOKING_CONFIG.MAX_ACTIVE_UNPAID - unpaidCount,
                getAvailableBookingSlots(
                    countedUnpaidAppointments.length,
                    failedAttempts
                )
            )
        );

    return {
        isBlocked,
        isFinalBlocked,
        restrictionReason,
        failedAttempts,
        unpaidCount,
        remainingAttempts,
        availableBookingSlots,
        hasUnpaidAppointment: unpaidCount > 0,
        canBook: !isBlocked && availableBookingSlots > 0,

        blockedUntil: isBlocked
            ? new Date(blockedUntil)
            : null,

        remainingSeconds: isBlocked
            ? Math.ceil((blockedUntil - now) / 1000)
            : 0,

        paymentTimeoutMinutes:
            BOOKING_CONFIG.PAYMENT_TIMEOUT_MINUTES
    };
};

// Validate booking eligibility
const validateBooking = async (
    tnx: Prisma.TransactionClient,
    patientId: string
) => {
    const unpaidAppointments = await tnx.appointment.findMany({
        where: {
            patientId,
            paymentStatus: PaymentStatus.Unpaid
        },
        select: {
            id: true,
            createdAt: true
        }
    });

    const status = getBookingStatus(
        patientId,
        unpaidAppointments
    );

    // Check active booking restriction
    if (status.isBlocked) {
        const remainingMinutes = Math.ceil(
            status.remainingSeconds / 60
        );

        const message = status.isFinalBlocked
            ? `Your booking access is restricted. Please try again after ${remainingMinutes} minute(s).`
            : status.restrictionReason === "BOOKING_COOLDOWN"
                ? `Please wait ${remainingMinutes} minute(s) before booking another appointment.`
                : `Your booking access is temporarily restricted due to incomplete payments. Please try again after ${remainingMinutes} minute(s).`;

        throw new ApiError(
            httpStatus.TOO_MANY_REQUESTS,
            message
        );
    }

    // Check available booking capacity
    if (!status.canBook) {
        throw new ApiError(
            httpStatus.CONFLICT,
            "You have reached your booking limit. Please complete your pending payments before booking another appointment."
        );
    }
};

// Apply penalty after unpaid appointment expiration
const applyBookingPenalty = (
    patientId: string,
    appointmentId: string,
    failedAt: Date = new Date()
) => {
    const record = getBookingRecord(patientId);

    const now = Date.now();
    const failedTime = failedAt.getTime();

    const windowStart =
        now - BOOKING_CONFIG.ATTEMPT_WINDOW_HOURS * HOUR_MS;

    // Prevent invalid, old and duplicate penalties
    if (
        !Number.isFinite(failedTime) ||
        failedTime > now ||
        failedTime <= windowStart ||
        failedTime <= record.resetBefore ||
        record.failedAttempts.has(appointmentId)
    ) {
        return record.failedAttempts.size;
    }

    // Record failed appointment
    record.failedAttempts.set(
        appointmentId,
        failedTime
    );

    const failedAttempts = record.failedAttempts.size;

    // Preserve existing final block without extending it
    if (record.finalBlockedUntil > now) {
        saveBookingRecord(patientId, record);

        return failedAttempts;
    }

    const penaltyMinutes = getPenaltyDuration(failedAttempts);

    // Apply final restriction
    if (failedAttempts >= BOOKING_CONFIG.MAX_FAILED_ATTEMPTS) {
        record.finalBlockedUntil =
            now + BOOKING_CONFIG.PENALTY_MINUTES.FINAL * MINUTE_MS;
    } else if (penaltyMinutes > 0) {
        record.blockedUntil = Math.max(
            record.blockedUntil,
            now + penaltyMinutes * MINUTE_MS
        );
    }

    saveBookingRecord(patientId, record);

    return failedAttempts;
};

// Remove inactive booking records
setInterval(() => {
    try {
        const now = Date.now();

        const windowStart =
            now - BOOKING_CONFIG.ATTEMPT_WINDOW_HOURS * HOUR_MS;

        const inactivePatients: string[] = [];

        for (const patientId of bookingRecords.keys()) {
            const record = getBookingRecord(patientId);

            if (
                !record.failedAttempts.size &&
                !record.blockedUntil &&
                !record.finalBlockedUntil &&
                record.resetBefore <= windowStart
            ) {
                inactivePatients.push(patientId);
            }
        }

        if (!inactivePatients.length) return;

        const updatedRecords = new Map(bookingRecords);

        for (const patientId of inactivePatients) {
            updatedRecords.delete(patientId);
        }

        saveBookingRecords(updatedRecords);

        for (const patientId of inactivePatients) {
            bookingRecords.delete(patientId);
        }
    } catch (error) {
        console.error("Booking history cleanup failed:", error);
    }
}, 15 * MINUTE_MS).unref();

export const BookingUtils = {
    validateBooking,
    applyBookingPenalty,
    getBookingStatus,
    registerBookingRestriction
};