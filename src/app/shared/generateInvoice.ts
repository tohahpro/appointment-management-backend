import PDFDocument from "pdfkit";

export interface IInvoiceData {
    invoiceId: string;
    appointmentId: string;
    patientName: string;
    patientEmail: string;
    doctorName: string;
    transactionId: string;
    amount: number;
    currency: string;
    paymentDate: string;
}

export const generateInvoice = (data: IInvoiceData): Promise<Buffer> => {
    return new Promise((resolve, reject) => {
        const doc = new PDFDocument({
            size: "A4",
            margin: 50
        });

        const buffers: Buffer[] = [];

        doc.on("data", (chunk: Buffer) => buffers.push(chunk));
        doc.on("end", () => resolve(Buffer.concat(buffers)));
        doc.on("error", reject);

        const primary = "#0F766E";
        const dark = "#0F172A";
        const muted = "#64748B";
        const border = "#E2E8F0";
        const light = "#F8FAFC";

        const amount = `${data.currency.toUpperCase()} ${data.amount.toFixed(2)}`;

        // Company Header
        doc.font("Helvetica-Bold")
            .fontSize(25)
            .fillColor(primary)
            .text("Tarevia", 50, 50);

        doc.font("Helvetica")
            .fontSize(11)
            .fillColor(muted)
            .text("HEALTH CARE", 50, 82);

        doc.font("Helvetica-Bold")
            .fontSize(24)
            .fillColor(dark)
            .text("INVOICE", 350, 50, {
                width: 195,
                align: "right"
            });

        doc.font("Helvetica")
            .fontSize(10)
            .fillColor(muted)
            .text(data.invoiceId, 320, 82, {
                width: 225,
                align: "right"
            });

        // Divider
        doc.moveTo(50, 115)
            .lineTo(545, 115)
            .strokeColor(border)
            .stroke();

        // Billing Information
        doc.font("Helvetica-Bold")
            .fontSize(10)
            .fillColor(muted)
            .text("BILL TO", 50, 140);

        doc.fontSize(15)
            .fillColor(dark)
            .text(data.patientName, 50, 160, {
                width: 245
            });

        doc.font("Helvetica")
            .fontSize(10)
            .fillColor(muted)
            .text(data.patientEmail, 50, 185, {
                width: 245
            });

        // Invoice Information
        doc.font("Helvetica-Bold")
            .fontSize(10)
            .fillColor(muted)
            .text("PAYMENT DATE", 350, 140, {
                width: 195,
                align: "right"
            });

        doc.font("Helvetica")
            .fontSize(12)
            .fillColor(dark)
            .text(data.paymentDate, 350, 160, {
                width: 195,
                align: "right"
            });

        // Paid Badge
        doc.roundedRect(475, 185, 70, 24, 5)
            .fill("#DCFCE7");

        doc.font("Helvetica-Bold")
            .fontSize(10)
            .fillColor("#15803D")
            .text("PAID", 475, 193, {
                width: 70,
                align: "center"
            });

        // Appointment Details
        doc.roundedRect(50, 235, 495, 125, 8)
            .fill(light);

        doc.font("Helvetica-Bold")
            .fontSize(12)
            .fillColor(dark)
            .text("Appointment Details", 65, 250);

        doc.font("Helvetica")
            .fontSize(10)
            .fillColor(muted)
            .text("Doctor", 65, 277)
            .text("Appointment ID", 65, 302)
            .text("Transaction ID", 65, 327);

        doc.fillColor(dark)
            .text(data.doctorName, 185, 277, { width: 340 })
            .text(data.appointmentId, 185, 302, { width: 340 })
            .text(data.transactionId, 185, 327, { width: 340 });

        // Table Header
        doc.roundedRect(50, 390, 495, 35, 5)
            .fill(primary);

        doc.font("Helvetica-Bold")
            .fontSize(10)
            .fillColor("#FFFFFF")
            .text("DESCRIPTION", 65, 403)
            .text("QTY", 345, 403)
            .text("AMOUNT", 400, 403, {
                width: 130,
                align: "right"
            });

        // Table Body
        doc.font("Helvetica")
            .fontSize(11)
            .fillColor(dark)
            .text("Medical Consultation", 65, 445)
            .text("1", 352, 445)
            .text(amount, 400, 445, {
                width: 130,
                align: "right"
            });

        doc.moveTo(50, 475)
            .lineTo(545, 475)
            .strokeColor(border)
            .stroke();

        // Payment Summary
        doc.font("Helvetica")
            .fontSize(11)
            .fillColor(muted)
            .text("Subtotal", 300, 495);

        doc.fillColor(dark)
            .text(amount, 400, 495, {
                width: 130,
                align: "right"
            });

        // Total Paid
        doc.roundedRect(290, 530, 255, 55, 6)
            .fill("#F0FDFA");

        doc.font("Helvetica-Bold")
            .fontSize(12)
            .fillColor(primary)
            .text("Total Paid", 305, 550);

        doc.fontSize(16)
            .text(amount, 395, 548, {
                width: 135,
                align: "right"
            });

        // Payment Confirmation
        doc.roundedRect(50, 615, 495, 65, 6)
            .fill("#F0FDF4");

        doc.font("Helvetica-Bold")
            .fontSize(12)
            .fillColor("#15803D")
            .text("Payment Successful", 65, 630);

        doc.font("Helvetica")
            .fontSize(10)
            .fillColor("#166534")
            .text(
                "Your appointment payment has been received successfully.",
                65,
                650,
                { width: 460 }
            );

        // Footer
        doc.moveTo(50, 725)
            .lineTo(545, 725)
            .strokeColor(border)
            .stroke();

        doc.font("Helvetica-Bold")
            .fontSize(11)
            .fillColor(dark)
            .text("Thank you for choosing Tarevia.", 50, 740, {
                width: 495,
                align: "center"
            });

        doc.font("Helvetica")
            .fontSize(9)
            .fillColor(muted)
            .text("This is a computer-generated invoice.", 50, 760, {
                width: 495,
                align: "center"
            });

        doc.end();
    });
};