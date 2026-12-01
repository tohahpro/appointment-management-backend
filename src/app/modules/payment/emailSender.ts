import nodemailer from "nodemailer";
import config from "../../../config";

interface IAttachment {
    filename: string;
    content: Buffer;
    contentType?: string;
}

const transporter = nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 587,
    secure: false,
    requireTLS: true,
    auth: {
        user: config.emailSender.email,
        pass: config.emailSender.app_pass
    }
});

const emailSender = async (
    email: string,
    html: string,
    subject = "Payment Invoice",
    attachments: IAttachment[] = []
) => {
    return transporter.sendMail({
        from: `"Tarevia Health Care" <${config.emailSender.email}>`,
        to: email,
        subject,
        html,
        attachments
    });
};

export default emailSender;