
import httpStatus from "http-status";
import {
  AppointmentStatus,
  PaymentStatus,
  Prisma,
  UserRole,
  UserStatus,
} from "@prisma/client";
import { IJWTPayload } from "../../types";
import ApiError from "../../errors/ApiError";
import { prisma } from "../../shared/prisma";

// TYPES

type DashboardScope = {
  doctorId?: string;
  patientId?: string;
};

type MonthlyCountRow = {
  month: string;
  count: number;
};

type MonthlyRevenueRow = {
  month: string;
  amount: number;
};

// COMMON HELPERS

const roundMoney = (amount: number) =>
  Math.round((amount + Number.EPSILON) * 100) / 100;

const getMonthlyRange = () => {
  const now = new Date();

  const startDate = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1)
  );

  const endDate = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)
  );

  const months = Array.from({ length: 12 }, (_, index) => {
    const date = new Date(
      Date.UTC(
        startDate.getUTCFullYear(),
        startDate.getUTCMonth() + index,
        1
      )
    );

    return {
      month: date.toISOString().slice(0, 7),
      label: date.toLocaleDateString("en-US", {
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      }),
    };
  });

  return { startDate, endDate, months };
};

const appointmentSelect = {
  id: true,
  status: true,
  paymentStatus: true,
  createdAt: true,
  schedule: {
    select: {
      id: true,
      startDateTime: true,
      endDateTime: true,
    },
  },
  doctor: {
    select: {
      id: true,
      name: true,
      profilePhoto: true,
      designation: true,
      appointmentFee: true,
    },
  },
  patient: {
    select: {
      id: true,
      name: true,
      profilePhoto: true,
    },
  },
} satisfies Prisma.AppointmentSelect;

// MONTHLY APPOINTMENT CHART

const getMonthlyAppointmentData = async (
  scope: DashboardScope = {}
) => {
  const { startDate, endDate, months } = getMonthlyRange();

  const doctorFilter = scope.doctorId
    ? Prisma.sql`AND a."doctorId" = ${scope.doctorId}`
    : Prisma.empty;

  const patientFilter = scope.patientId
    ? Prisma.sql`AND a."patientId" = ${scope.patientId}`
    : Prisma.empty;

  const records = await prisma.$queryRaw<MonthlyCountRow[]>`
    SELECT
      TO_CHAR(
        DATE_TRUNC('month', a."createdAt"),
        'YYYY-MM'
      ) AS "month",
      COUNT(*)::INTEGER AS "count"
    FROM "appointments" a
    WHERE
      a."createdAt" >= ${startDate}
      AND a."createdAt" < ${endDate}
      ${doctorFilter}
      ${patientFilter}
    GROUP BY 1
    ORDER BY 1 ASC
  `;

  const dataMap = new Map(
    records.map((item) => [item.month, Number(item.count)])
  );

  return months.map(({ month, label }) => ({
    month,
    label,
    count: dataMap.get(month) ?? 0,
  }));
};

// MONTHLY REVENUE / SPENDING CHART

const getMonthlyRevenueData = async (
  scope: DashboardScope = {}
) => {
  const { startDate, endDate, months } = getMonthlyRange();

  const doctorFilter = scope.doctorId
    ? Prisma.sql`AND a."doctorId" = ${scope.doctorId}`
    : Prisma.empty;

  const patientFilter = scope.patientId
    ? Prisma.sql`AND a."patientId" = ${scope.patientId}`
    : Prisma.empty;

  const records = await prisma.$queryRaw<MonthlyRevenueRow[]>`
    SELECT
      TO_CHAR(
        DATE_TRUNC('month', p."createdAt"),
        'YYYY-MM'
      ) AS "month",
      COALESCE(
        SUM(p."amount"), 0
      )::DOUBLE PRECISION AS "amount"
    FROM "payments" p
    INNER JOIN "appointments" a
      ON a."id" = p."appointmentId"
    WHERE
      p."createdAt" >= ${startDate}
      AND p."createdAt" < ${endDate}
      AND p."status"::text = ${PaymentStatus.Paid}
      ${doctorFilter}
      ${patientFilter}
    GROUP BY 1
    ORDER BY 1 ASC
  `;

  const dataMap = new Map(
    records.map((item) => [item.month, Number(item.amount)])
  );

  return months.map(({ month, label }) => ({
    month,
    label,
    amount: roundMoney(dataMap.get(month) ?? 0),
  }));
};

// APPOINTMENT ANALYTICS

const getAppointmentAnalytics = async (
  where: Prisma.AppointmentWhereInput = {},
  scope: DashboardScope = {}
) => {
  const now = new Date();

  const upcomingWhere: Prisma.AppointmentWhereInput = {
    AND: [
      where,
      {
        status: {
          in: [
            AppointmentStatus.SCHEDULE,
            AppointmentStatus.INPROGRESS,
          ],
        },
        schedule: {
          startDateTime: {
            gte: now,
          },
        },
      },
    ],
  };

  const [
    appointmentCount,
    statusGroups,
    upcomingAppointmentCount,
    nextAppointment,
    recentAppointments,
    barChartData,
  ] = await Promise.all([
    prisma.appointment.count({ where }),

    prisma.appointment.groupBy({
      by: ["status"],
      where,
      _count: {
        id: true,
      },
    }),

    prisma.appointment.count({
      where: upcomingWhere,
    }),

    prisma.appointment.findFirst({
      where: upcomingWhere,
      orderBy: {
        schedule: {
          startDateTime: "asc",
        },
      },
      select: appointmentSelect,
    }),

    prisma.appointment.findMany({
      where,
      take: 5,
      orderBy: {
        createdAt: "desc",
      },
      select: appointmentSelect,
    }),

    getMonthlyAppointmentData(scope),
  ]);

  const formattedAppointmentStatusDistribution =
    Object.values(AppointmentStatus).map((status) => {
      const result = statusGroups.find(
        (item) => item.status === status
      );

      return {
        status,
        count: result?._count.id ?? 0,
      };
    });

  const getStatusCount = (status: AppointmentStatus) =>
    formattedAppointmentStatusDistribution.find(
      (item) => item.status === status
    )?.count ?? 0;

  const completedAppointments = getStatusCount(
    AppointmentStatus.COMPLETED
  );

  const cancelledAppointments = getStatusCount(
    AppointmentStatus.CANCELLED
  );

  const scheduledAppointments = getStatusCount(
    AppointmentStatus.SCHEDULE
  );

  const inProgressAppointments = getStatusCount(
    AppointmentStatus.INPROGRESS
  );

  const completionRate =
    appointmentCount > 0
      ? Number(
          (
            (completedAppointments / appointmentCount) *
            100
          ).toFixed(2)
        )
      : 0;

  return {
    appointmentCount,
    completedAppointments,
    cancelledAppointments,
    scheduledAppointments,
    inProgressAppointments,
    upcomingAppointmentCount,
    completionRate,
    nextAppointment,
    recentAppointments,
    formattedAppointmentStatusDistribution,
    barChartData,
  };
};

// PAYMENT ANALYTICS

const getPaymentAnalytics = async (
  where: Prisma.PaymentWhereInput = {}
) => {
  const paymentGroups = await prisma.payment.groupBy({
    by: ["status"],
    where,
    _count: {
      id: true,
    },
    _sum: {
      amount: true,
    },
  });

  const formattedPaymentStatusDistribution =
    Object.values(PaymentStatus).map((status) => {
      const result = paymentGroups.find(
        (item) => item.status === status
      );

      return {
        status,
        count: result?._count.id ?? 0,
        amount: roundMoney(result?._sum.amount ?? 0),
      };
    });

  const findPayment = (status: PaymentStatus) =>
    formattedPaymentStatusDistribution.find(
      (item) => item.status === status
    );

  const paid = findPayment(PaymentStatus.Paid);
  const unpaid = findPayment(PaymentStatus.Unpaid);
  const refunded = findPayment(PaymentStatus.Refunded);

  const paidPaymentCount = paid?.count ?? 0;
  const unpaidPaymentCount = unpaid?.count ?? 0;
  const refundedPaymentCount = refunded?.count ?? 0;

  const totalRevenueAmount = paid?.amount ?? 0;
  const unpaidAmount = unpaid?.amount ?? 0;
  const refundedAmount = refunded?.amount ?? 0;

  const paymentCount =
    paidPaymentCount +
    unpaidPaymentCount +
    refundedPaymentCount;

  const averagePaidPaymentAmount =
    paidPaymentCount > 0
      ? roundMoney(totalRevenueAmount / paidPaymentCount)
      : 0;

  return {
    paymentCount,
    paidPaymentCount,
    unpaidPaymentCount,
    refundedPaymentCount,
    totalRevenueAmount,
    unpaidAmount,
    refundedAmount,
    averagePaidPaymentAmount,
    formattedPaymentStatusDistribution,
  };
};

// ADMIN METADATA

const getAdminMetaData = async () => {
  const now = new Date();

  const startOfMonth = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)
  );

  const [
    appointmentAnalytics,
    financialSummary,
    userCount,
    patientCount,
    doctorCount,
    adminCount,
    superAdminCount,
    prescriptionCount,
    reviewCount,
    specialtyCount,
    activeUserCount,
    activeDoctorCount,
    newPatientsThisMonth,
    userStatusGroups,
    topDoctors,
    monthlyRevenueData,
  ] = await Promise.all([
    getAppointmentAnalytics(),

    getPaymentAnalytics(),

    prisma.user.count(),

    prisma.patient.count(),

    prisma.doctor.count(),

    prisma.admin.count(),

    prisma.user.count({
      where: {
        role: UserRole.SUPER_ADMIN,
      },
    }),

    prisma.prescription.count(),

    prisma.review.count(),

    prisma.specialties.count(),

    prisma.user.count({
      where: {
        status: UserStatus.ACTIVE,
      },
    }),

    prisma.doctor.count({
      where: {
        isDeleted: false,
        user: {
          status: UserStatus.ACTIVE,
        },
      },
    }),

    prisma.patient.count({
      where: {
        createdAt: {
          gte: startOfMonth,
        },
      },
    }),

    prisma.user.groupBy({
      by: ["status"],
      _count: {
        id: true,
      },
    }),

    prisma.doctor.findMany({
      where: {
        isDeleted: false,
      },
      take: 5,
      orderBy: {
        appointments: {
          _count: "desc",
        },
      },
      select: {
        id: true,
        name: true,
        profilePhoto: true,
        designation: true,
        experience: true,
        averageRating: true,
        appointmentFee: true,
        _count: {
          select: {
            appointments: true,
            reviews: true,
          },
        },
      },
    }),

    getMonthlyRevenueData(),
  ]);

  const formattedUserStatusDistribution =
    Object.values(UserStatus).map((status) => {
      const result = userStatusGroups.find(
        (item) => item.status === status
      );

      return {
        status,
        count: result?._count.id ?? 0,
      };
    });

  const barChartData = appointmentAnalytics.barChartData;

  const pieChartData =
    appointmentAnalytics.formattedAppointmentStatusDistribution;

  return {
    userCount,
    patientCount,
    doctorCount,
    adminCount,
    superAdminCount,
    activeUserCount,
    activeDoctorCount,
    newPatientsThisMonth,
    specialtyCount,
    prescriptionCount,
    reviewCount,

    ...appointmentAnalytics,

    paymentCount: financialSummary.paymentCount,

    // Backward compatible with the previous response
    totalRevenue: {
      _sum: {
        amount: financialSummary.totalRevenueAmount,
      },
    },

    totalRevenueAmount: financialSummary.totalRevenueAmount,

    financialSummary,

    formattedUserStatusDistribution,

    barChartData,
    pieChartData,
    monthlyRevenueData,

    topDoctors,
  };
};

// DOCTOR METADATA

const getDoctorMetaData = async (user: IJWTPayload) => {
  const doctorData = await prisma.doctor.findUniqueOrThrow({
    where: {
      email: user.email,
    },
    select: {
      id: true,
      name: true,
      email: true,
      profilePhoto: true,
      designation: true,
      experience: true,
      appointmentFee: true,
      averageRating: true,
    },
  });

  const doctorId = doctorData.id;

  const appointmentWhere: Prisma.AppointmentWhereInput = {
    doctorId,
  };

  const paymentWhere: Prisma.PaymentWhereInput = {
    appointment: {
      doctorId,
    },
  };

  const [
    appointmentAnalytics,
    financialSummary,
    patientGroups,
    reviewStats,
    prescriptionCount,
    totalScheduleCount,
    availableScheduleCount,
    monthlyRevenueData,
  ] = await Promise.all([
    getAppointmentAnalytics(appointmentWhere, {
      doctorId,
    }),

    getPaymentAnalytics(paymentWhere),

    prisma.appointment.groupBy({
      by: ["patientId"],
      where: {
        doctorId,
      },
      _count: {
        id: true,
      },
    }),

    prisma.review.aggregate({
      where: {
        doctorId,
      },
      _count: {
        id: true,
      },
      _avg: {
        rating: true,
      },
    }),

    prisma.prescription.count({
      where: {
        doctorId,
      },
    }),

    prisma.schedule.count({
      where: {
        doctorId,
      },
    }),

    prisma.schedule.count({
      where: {
        doctorId,
        isBooked: false,
        startDateTime: {
          gte: new Date(),
        },
      },
    }),

    getMonthlyRevenueData({
      doctorId,
    }),
  ]);

  const reviewCount = reviewStats._count.id;

  const averageRating = Number(
    (reviewStats._avg.rating ?? 0).toFixed(2)
  );

  return {
    doctorProfile: doctorData,

    patientCount: patientGroups.length,
    reviewCount,
    averageRating,
    prescriptionCount,

    totalScheduleCount,
    availableScheduleCount,

    ...appointmentAnalytics,

    paymentCount: financialSummary.paymentCount,

    totalRevenue: {
      _sum: {
        amount: financialSummary.totalRevenueAmount,
      },
    },

    totalRevenueAmount: financialSummary.totalRevenueAmount,

    financialSummary,
    monthlyRevenueData,
  };
};

// PATIENT METADATA

const getPatientMetaData = async (user: IJWTPayload) => {
  const patientData = await prisma.patient.findUniqueOrThrow({
    where: {
      email: user.email,
    },
    select: {
      id: true,
      name: true,
      email: true,
      profilePhoto: true,
    },
  });

  const patientId = patientData.id;

  const appointmentWhere: Prisma.AppointmentWhereInput = {
    patientId,
  };

  const paymentWhere: Prisma.PaymentWhereInput = {
    appointment: {
      patientId,
    },
  };

  const [
    appointmentAnalytics,
    financialSummary,
    prescriptionCount,
    reviewCount,
    monthlySpendingData,
  ] = await Promise.all([
    getAppointmentAnalytics(appointmentWhere, {
      patientId,
    }),

    getPaymentAnalytics(paymentWhere),

    prisma.prescription.count({
      where: {
        patientId,
      },
    }),

    prisma.review.count({
      where: {
        patientId,
      },
    }),

    getMonthlyRevenueData({
      patientId,
    }),
  ]);

  return {
    patientProfile: patientData,

    prescriptionCount,
    reviewCount,

    ...appointmentAnalytics,

    paymentCount: financialSummary.paymentCount,

    totalSpent: financialSummary.totalRevenueAmount,
    totalRefunded: financialSummary.refundedAmount,
    unpaidAmount: financialSummary.unpaidAmount,

    financialSummary,

    monthlySpendingData,
  };
};

// FETCH DASHBOARD METADATA

const fetchDashboardMetaData = async (
  user: IJWTPayload
) => {
  switch (user.role) {
    case UserRole.SUPER_ADMIN:
    case UserRole.ADMIN:
      return getAdminMetaData();

    case UserRole.DOCTOR:
      return getDoctorMetaData(user);

    case UserRole.PATIENT:
      return getPatientMetaData(user);

    default:
      throw new ApiError(
        httpStatus.BAD_REQUEST,
        "Invalid user role"
      );
  }
};

// EXPORT

export const MetaService = {
  fetchDashboardMetaData,
};
