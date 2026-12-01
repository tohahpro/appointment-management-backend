import { PaymentStatus } from "@prisma/client";
import { prisma } from "../../shared/prisma";
import { paymentSuccessTemplate } from "./payment.template";
import emailSender from "./emailSender";
import { generateInvoice } from "../../shared/generateInvoice";

export const sendPaymentInvoice = async (paymentId: string) => {
    const payment = await prisma.payment.findUniqueOrThrow({
        where: {
            id: paymentId
        },
        include: {
            appointment: {
                include: {
                    patient: true,
                    doctor: true
                }
            }
        }
    });

    if (payment.status !== PaymentStatus.Paid) return;

    const { appointment } = payment;
    const { patient, doctor } = appointment;

    const invoiceData = {
        invoiceId: `INV-${payment.id}`,
        appointmentId: appointment.id,
        patientName: patient.name,
        patientEmail: patient.email,
        doctorName: doctor.name,
        transactionId: payment.transactionId,
        amount: Number(payment.amount),
        currency: "bdt",
        paymentDate: new Date().toISOString().slice(0, 10)
    };

    const invoice = await generateInvoice(invoiceData);
    const html = paymentSuccessTemplate(invoiceData);

    const result = await emailSender(
        patient.email,
        html,
        "Payment Successful - Tarevia Health Care",
        [
            {
                filename: `${invoiceData.invoiceId}.pdf`,
                content: invoice,
                contentType: "application/pdf"
            }
        ]
    );

    console.log("Invoice email sent successfully");

    return result;
};