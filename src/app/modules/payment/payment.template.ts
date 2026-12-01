interface IPaymentEmailData {
    amount: number;
    currency: string;
}

export const paymentSuccessTemplate = (data: IPaymentEmailData) => {
    const amount = data.amount.toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });

    const currency = data.currency.toUpperCase();
    const year = new Date().getFullYear();

    return `
        <table width="100%" cellpadding="0" cellspacing="0" role="presentation"
            style="background:#edf2f6;font-family:Arial,Helvetica,sans-serif;color:#334155;">

            <tr>
                <td align="center" style="padding:36px 12px;">

                    <table width="100%" cellpadding="0" cellspacing="0" role="presentation"
                        style="max-width:580px;background:#ffffff;border-radius:20px;overflow:hidden;">

                        <!-- Header -->
                        <tr>
                            <td style="background:#102b36;padding:32px;">

                                <table width="100%" cellpadding="0" cellspacing="0" role="presentation">
                                    <tr>
                                        <td>
                                            <h1 style="margin:0;font-size:30px;
                                                font-weight:800;letter-spacing:-1.5px;color:#ffffff;">
                                                Tarevia<span style="color:#82e5ce;">.</span>
                                            </h1>

                                            <p style="margin:6px 0 0;font-size:9px;
                                                letter-spacing:2px;color:#a4c4cb;">
                                                CARE THAT CONNECTS
                                            </p>
                                        </td>

                                        <td align="right" style="font-size:10px;
                                            letter-spacing:1px;color:#b5d4d7;">
                                            PAYMENT RECEIPT
                                        </td>
                                    </tr>
                                </table>

                                <div style="margin-top:38px;">

                                    <p style="margin:0 0 12px;color:#82e5ce;
                                        font-size:10px;font-weight:bold;letter-spacing:2px;">
                                        PAYMENT CONFIRMED
                                    </p>

                                    <h2 style="margin:0;color:#ffffff;
                                        font-size:34px;letter-spacing:-1px;">
                                        You're all set.
                                    </h2>

                                    <p style="margin:12px 0 0;color:#c1d5db;
                                        font-size:14px;line-height:1.7;">
                                        Your healthcare journey continues with Tarevia.
                                    </p>

                                </div>

                            </td>
                        </tr>

                        <!-- Main Content -->
                        <tr>
                            <td style="padding:32px 28px;">

                                <!-- Success Message -->
                                <table width="100%" cellpadding="0" cellspacing="0" role="presentation">
                                    <tr>
                                        <td width="58" valign="middle">
                                            <div style="width:48px;height:48px;
                                                line-height:48px;text-align:center;
                                                background:#e5f7ef;border-radius:50%;
                                                font-size:25px;font-weight:bold;color:#168365;">
                                                &#10003;
                                            </div>
                                        </td>

                                        <td valign="middle">
                                            <h2 style="margin:0;color:#102b36;font-size:21px;">
                                                Payment successful
                                            </h2>

                                            <p style="margin:7px 0 0;font-size:13px;
                                                color:#64748b;line-height:1.6;">
                                                Your payment has been securely received.
                                            </p>
                                        </td>
                                    </tr>
                                </table>

                                <!-- Payment Summary -->
                                <table width="100%" cellpadding="0" cellspacing="0" role="presentation"
                                    style="margin-top:28px;background:#f4f8f8;
                                    border:1px solid #dfe8e8;border-radius:14px;">

                                    <tr>
                                        <td style="padding:24px;">

                                            <table width="100%" cellpadding="0" cellspacing="0" role="presentation">
                                                <tr>
                                                    <td style="font-size:10px;letter-spacing:1.2px;
                                                        font-weight:bold;color:#64748b;">
                                                        TOTAL AMOUNT PAID
                                                    </td>

                                                    <td align="right">
                                                        <span style="display:inline-block;
                                                            background:#dcfce7;color:#15803d;
                                                            padding:6px 12px;border-radius:20px;
                                                            font-size:11px;font-weight:bold;">
                                                            &#10003; Paid
                                                        </span>
                                                    </td>
                                                </tr>
                                            </table>

                                            <div style="margin:18px 0 24px;color:#102b36;">

                                                <span style="font-size:15px;font-weight:600;
                                                    color:#64748b;">
                                                    ${currency}
                                                </span>

                                                <span style="font-size:38px;font-weight:800;
                                                    letter-spacing:-1.5px;">
                                                    ${amount}
                                                </span>

                                            </div>

                                            <table width="100%" cellpadding="0" cellspacing="0" role="presentation"
                                                style="border-top:1px solid #dfe8e8;">

                                                <tr>
                                                    <td style="padding-top:18px;color:#64748b;font-size:13px;">
                                                        Payment method
                                                    </td>

                                                    <td align="right" style="padding-top:18px;
                                                        color:#102b36;font-size:13px;font-weight:600;">
                                                        Stripe
                                                    </td>
                                                </tr>

                                                <tr>
                                                    <td style="padding-top:14px;color:#64748b;font-size:13px;">
                                                        Payment status
                                                    </td>

                                                    <td align="right" style="padding-top:14px;
                                                        color:#168365;font-size:13px;font-weight:600;">
                                                        Successful
                                                    </td>
                                                </tr>

                                                <tr>
                                                    <td style="padding-top:14px;color:#64748b;font-size:13px;">
                                                        Service
                                                    </td>

                                                    <td align="right" style="padding-top:14px;
                                                        color:#102b36;font-size:13px;font-weight:600;">
                                                        Medical Consultation
                                                    </td>
                                                </tr>

                                            </table>

                                        </td>
                                    </tr>
                                </table>

                                <!-- Invoice Section -->
                                <h3 style="margin:30px 0 10px;font-size:17px;color:#102b36;">
                                    Your payment invoice
                                </h3>

                                <p style="margin:0;font-size:14px;line-height:1.8;color:#64748b;">
                                    We've attached your official payment invoice to this email.
                                    Please keep it for your personal records.
                                </p>

                                <!-- Attachment Information -->
                                <table width="100%" cellpadding="0" cellspacing="0" role="presentation"
                                    style="margin-top:18px;border:1px solid #dfe8e8;border-radius:12px;">

                                    <tr>
                                        <td style="padding:15px;">

                                            <table width="100%" cellpadding="0" cellspacing="0" role="presentation">
                                                <tr>
                                                    <td width="56">
                                                        <div style="width:42px;height:46px;
                                                            background:#eaf3f2;border-radius:8px;
                                                            line-height:46px;text-align:center;
                                                            color:#0f766e;font-size:11px;font-weight:bold;">
                                                            PDF
                                                        </div>
                                                    </td>

                                                    <td>
                                                        <p style="margin:0;font-size:13px;
                                                            font-weight:bold;color:#102b36;">
                                                            Payment Invoice
                                                        </p>

                                                        <p style="margin:6px 0 0;font-size:11px;color:#94a3b8;">
                                                            PDF document &middot; Attached to this email
                                                        </p>
                                                    </td>
                                                </tr>
                                            </table>

                                        </td>
                                    </tr>
                                </table>

                                <!-- Closing Message -->
                                <div style="margin-top:30px;padding-top:24px;
                                    border-top:1px solid #e2e8f0;">

                                    <p style="margin:0;font-size:14px;
                                        line-height:1.8;color:#475569;">
                                        Thank you for trusting Tarevia with your healthcare needs.
                                    </p>

                                    <p style="margin:22px 0 5px;font-size:13px;color:#64748b;">
                                        With care,
                                    </p>

                                    <p style="margin:0;font-size:14px;
                                        font-weight:bold;color:#102b36;">
                                        The Tarevia Team
                                    </p>

                                </div>

                            </td>
                        </tr>

                        <!-- Footer -->
                        <tr>
                            <td align="center" style="background:#f8fafc;
                                padding:28px 24px;border-top:1px solid #e2e8f0;">

                                <h2 style="margin:0;color:#102b36;font-size:24px;
                                    font-weight:800;letter-spacing:-1px;">
                                    Tarevia<span style="color:#0f766e;">.</span>
                                </h2>

                                <p style="margin:8px 0 20px;font-size:12px;color:#64748b;">
                                    Thoughtful care. Seamless experience.
                                </p>

                                <div style="border-top:1px solid #e2e8f0;padding-top:18px;">

                                    <p style="margin:0;font-size:11px;
                                        line-height:1.8;color:#94a3b8;">
                                        This is an automated transactional email.
                                        <br>
                                        Please do not reply directly to this message.
                                    </p>

                                    <p style="margin:12px 0 0;font-size:11px;color:#94a3b8;">
                                        &copy; ${year} Tarevia. All rights reserved.
                                    </p>

                                </div>

                            </td>
                        </tr>

                    </table>

                </td>
            </tr>

        </table>
    `;
};

