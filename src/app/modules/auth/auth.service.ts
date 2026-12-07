import { PrismaClient, UserStatus } from "@prisma/client"

import bcrypt from "bcryptjs"
import { jwtHelper } from "../../helper/jwtHelper"
import config from "../../../config"
import httpStatus from "http-status"
import ApiError from "../../errors/ApiError"
import { Secret } from "jsonwebtoken"
import emailSender from "./emailSender"
import { IJWTPayload } from "../../types"

const prisma = new PrismaClient()

const login = async (payload: { email: string, password: string }) => {
    const user = await prisma.user.findUnique({
        where: {
            email: payload.email
        }
    })

    if (!user) {
        throw new ApiError(httpStatus.BAD_REQUEST, "Oops! Email Not Registered !")
    }

    const admin = await prisma.admin.findUnique({
        where: {
            email: payload.email
        }
    })

    const isCorrectPassword = await bcrypt.compare(payload.password, user.password as string)
    if (!isCorrectPassword) {
        throw new ApiError(httpStatus.BAD_REQUEST, "Password is incorrect.")
    }
    const jwtPayload = {
        email: user.email,
        role: user.role
    }
    const accessToken = jwtHelper.generateToken(jwtPayload, config.JWT.JWT_ACCESS_SECRET as string, config.JWT.JWT_ACCESS_EXPIRES as string)

    const refreshToken = jwtHelper.generateToken(jwtPayload, config.JWT.JWT_REFRESH_SECRET as string, config.JWT.JWT_REFRESH_EXPIRES as string)


    return {
        accessToken,
        refreshToken
    };
}

const getMe = async (session: any) => {
    const accessToken = session.accessToken;
    const decodedData = jwtHelper.verifyToken(accessToken, config.JWT.JWT_ACCESS_SECRET as Secret);

    const userData = await prisma.user.findUniqueOrThrow({
        where: {
            email: decodedData.email,
            // status: UserStatus.ACTIVE
        },
        select: {
            id: true,
            email: true,
            role: true,
            status: true,
            authtype: true,
            createdAt: true,
            updatedAt: true,

            admin: {
                select: {
                    id: true,
                    name: true,
                    email: true,
                    profilePhoto: true,
                    address: true,
                    contactNumber: true,
                    isDeleted: true,
                }
            },

            doctor: {
                select: {
                    id: true,
                    name: true,
                    email: true,
                    profilePhoto: true,
                    contactNumber: true,
                    address: true,
                    registrationNumber: true,
                    experience: true,
                    gender: true,
                    appointmentFee: true,
                    qualification: true,
                    currentWorkingPlace: true,
                    designation: true,
                    averageRating: true,
                    isDeleted: true,


                    doctorSpecialties: {
                        include: {
                            specialities: true
                        }
                    }
                }
            },

            patient: {
                select: {
                    id: true,
                    name: true,
                    email: true,
                    profilePhoto: true,
                    address: true,
                    contactNumber: true,
                    isDeleted: true,
                }
            }
        }
    });

    return userData;

}

const refreshToken = async (token: string) => {
    let decodedData;
    try {
        decodedData = jwtHelper.verifyToken(token, config.JWT.JWT_REFRESH_SECRET as Secret);
    }
    catch (err) {
        throw new Error("You are not authorized!")
    }

    const userData = await prisma.user.findUniqueOrThrow({
        where: {
            email: decodedData.email,
            status: UserStatus.ACTIVE
        }
    });

    const accessToken = jwtHelper.generateToken({
        email: userData.email,
        role: userData.role
    },
        config.JWT.JWT_ACCESS_SECRET as Secret,
        config.JWT.JWT_ACCESS_EXPIRES as string
    );

    const refreshToken = jwtHelper.generateToken({
        email: userData.email,
        role: userData.role
    },
        config.JWT.JWT_REFRESH_SECRET as Secret,
        config.JWT.JWT_REFRESH_EXPIRES as string
    );

    return {
        accessToken, refreshToken
    };

};

const changePassword = async (user: IJWTPayload, payload: any) => {
    const userData = await prisma.user.findFirst({
        where: {
            email: user.email,
            status: UserStatus.ACTIVE
        }
    });

    if (!userData) {
        throw new ApiError(httpStatus.BAD_REQUEST, "User not found!")
    }

    const isCorrectPassword: boolean = await bcrypt.compare(payload.oldPassword, userData.password as string);

    if (!isCorrectPassword) {
        throw new ApiError(httpStatus.BAD_REQUEST, "Old password is incorrect!");
    }

    const hashedPassword: string = await bcrypt.hash(payload.newPassword, Number(config.bcryptSalt));

    await prisma.user.update({
        where: {
            email: userData.email
        },
        data: {
            password: hashedPassword
        }
    })

    return {
        message: "Password changed successfully!"
    }
};

const forgotPassword = async (payload: { email: string }) => {
    const userData = await prisma.user.findUniqueOrThrow({
        where: {
            email: payload.email,
            status: UserStatus.ACTIVE
        }
    });

    const resetPassToken = jwtHelper.generateToken(
        { email: userData.email, userId: userData.id, role: userData.role },
        config.JWT.RESET_PASS_SECRET as Secret,
        config.JWT.RESET_PASS_TOKEN_EXPIRES as string
    )

    const resetPassLink = config.JWT.RESET_PASS_LINK + `?email=${encodeURIComponent(userData.email)}&token=${resetPassToken}`;


    await emailSender(
        userData.email,
        `
    <!DOCTYPE html>
    <html lang="en">
    <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <meta name="color-scheme" content="light">
        <title>Reset Your Password | Tarevia</title>
    </head>

    <body style="
        margin:0;
        padding:0;
        background-color:#eef2f7;
        font-family:Arial,Helvetica,sans-serif;
        -webkit-font-smoothing:antialiased;
        -webkit-text-size-adjust:100%;
    ">

        <!-- Email Preview Text -->

        <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">
            Securely reset your Tarevia account password.
            Your reset link is valid for 15 minutes.
        </div>

        <!-- Main Wrapper -->

        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"
            style="width:100%;background-color:#eef2f7;">

            <tr>
                <td align="center" style="padding:32px 12px;">

                    <!-- Email Container -->

                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"
                        style="
                            width:100%;
                            max-width:600px;
                            background-color:#ffffff;
                            border:1px solid #e2e8f0;
                            border-radius:16px;
                            overflow:hidden;
                            box-shadow:0 8px 32px rgba(15,23,42,0.06);
                        ">

                        <!-- ================= HEADER ================= -->

                        <tr>
                            <td align="center" bgcolor="#102747"
                                style="
                                    padding:34px 24px;
                                    background-color:#102747;
                                    border-radius:15px 15px 0 0;
                                ">

                                <h1 style="
                                    margin:0;
                                    color:#ffffff;
                                    font-size:36px;
                                    line-height:44px;
                                    font-weight:700;
                                    letter-spacing:-1.5px;
                                ">
                                    Tarevia<span style="color:#60a5fa;">.</span>
                                </h1>

                                <p style="
                                    margin:8px 0 0;
                                    color:#bfdbfe;
                                    font-size:10px;
                                    font-weight:600;
                                    letter-spacing:2.5px;
                                    line-height:18px;
                                ">
                                    YOUR HEALTH, OUR PRIORITY
                                </p>

                            </td>
                        </tr>

                        <!-- Accent Line -->

                        <tr>
                            <td bgcolor="#2563eb"
                                style="height:4px;background-color:#2563eb;font-size:0;line-height:0;">
                                &nbsp;
                            </td>
                        </tr>

                        <!-- ================= HERO SECTION ================= -->

                        <tr>
                            <td align="center" style="padding:36px 28px 26px;">

                                <!-- Security Icon -->

                                <table role="presentation" cellspacing="0" cellpadding="0" border="0"
                                    style="margin:0 auto;">

                                    <tr>
                                        <td align="center" valign="middle"
                                            width="76" height="76"
                                            bgcolor="#eff6ff"
                                            style="
                                                width:76px;
                                                height:76px;
                                                border:1px solid #dbeafe;
                                                border-radius:20px;
                                                background-color:#eff6ff;
                                                font-size:34px;
                                                line-height:76px;
                                            ">
                                            &#128274;
                                        </td>
                                    </tr>

                                </table>

                                <p style="
                                    margin:22px 0 10px;
                                    color:#2563eb;
                                    font-size:10px;
                                    font-weight:700;
                                    letter-spacing:2px;
                                    line-height:16px;
                                ">
                                    ACCOUNT SECURITY
                                </p>

                                <h2 style="
                                    margin:0;
                                    color:#0f172a;
                                    font-size:30px;
                                    line-height:38px;
                                    font-weight:700;
                                    letter-spacing:-0.8px;
                                ">
                                    Reset your password
                                </h2>

                                <p style="
                                    margin:12px 0 0;
                                    color:#64748b;
                                    font-size:14px;
                                    line-height:24px;
                                ">
                                    Let's get you securely back into your account.
                                </p>

                            </td>
                        </tr>

                        <!-- ================= MAIN CONTENT ================= -->

                        <tr>
                            <td style="padding:0 28px 32px;">

                                <!-- Divider -->

                                <div style="
                                    height:1px;
                                    background-color:#e2e8f0;
                                    margin-bottom:28px;
                                "></div>

                                <p style="
                                    margin:0 0 14px;
                                    color:#0f172a;
                                    font-size:16px;
                                    font-weight:600;
                                    line-height:24px;
                                ">
                                    Hello,
                                </p>

                                <p style="
                                    margin:0 0 28px;
                                    color:#475569;
                                    font-size:14px;
                                    line-height:26px;
                                ">
                                    We received a request to reset the password
                                    for your <strong style="color:#0f172a;">Tarevia</strong>
                                    account. To create a new password and regain
                                    access to your healthcare account, please
                                    click the button below.
                                </p>

                                <!-- ================= RESET BUTTON ================= -->

                                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">

                                    <tr>
                                        <td align="center"
                                            bgcolor="#2563eb"
                                            style="
                                                background-color:#2563eb;
                                                border-radius:10px;
                                            ">

                                            <a href="${resetPassLink}"
                                                target="_blank"
                                                style="
                                                    display:block;
                                                    padding:17px 24px;
                                                    border:1px solid #2563eb;
                                                    border-radius:10px;
                                                    color:#ffffff;
                                                    font-size:15px;
                                                    font-weight:700;
                                                    line-height:22px;
                                                    text-align:center;
                                                    text-decoration:none;
                                                ">
                                                Reset My Password
                                                &nbsp; &#8594;
                                            </a>

                                        </td>
                                    </tr>

                                </table>

                                <!-- ================= EXPIRATION NOTICE ================= -->

                                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"
                                    style="
                                        margin-top:18px;
                                        background-color:#fffbeb;
                                        border:1px solid #fde68a;
                                        border-radius:8px;
                                    ">

                                    <tr>
                                        <td align="center" style="padding:13px 16px;">

                                            <p style="
                                                margin:0;
                                                color:#92400e;
                                                font-size:13px;
                                                line-height:22px;
                                            ">
                                                &#9201; This link expires in
                                                <strong>15 minutes.</strong>
                                            </p>

                                        </td>
                                    </tr>

                                </table>

                                <!-- ================= ALTERNATIVE RESET LINK ================= -->

                                <p style="
                                    margin:28px 0 12px;
                                    color:#64748b;
                                    font-size:13px;
                                    line-height:22px;
                                ">
                                    If the button doesn't work, copy and paste
                                    the following link into your browser:
                                </p>

                                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"
                                    style="
                                        width:100%;
                                        table-layout:fixed;
                                        border:1px solid #e2e8f0;
                                        border-radius:8px;
                                        background-color:#f8fafc;
                                    ">

                                    <tr>
                                        <td style="padding:14px 16px;">

                                            <p style="
                                                margin:0;
                                                color:#2563eb;
                                                font-size:12px;
                                                line-height:21px;
                                                word-break:break-all;
                                                overflow-wrap:anywhere;
                                            ">
                                                <a href="${resetPassLink}"
                                                    target="_blank"
                                                    style="
                                                        color:#2563eb;
                                                        text-decoration:none;
                                                        word-break:break-all;
                                                    ">
                                                    ${resetPassLink}
                                                </a>
                                            </p>

                                        </td>
                                    </tr>

                                </table>

                                <!-- ================= SECURITY INFORMATION ================= -->

                                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"
                                    style="
                                        margin-top:28px;
                                        background-color:#eff6ff;
                                        border:1px solid #dbeafe;
                                        border-left:4px solid #2563eb;
                                        border-radius:8px;
                                    ">

                                    <tr>
                                        <td style="padding:20px;">

                                            <h3 style="
                                                margin:0 0 14px;
                                                color:#1e3a8a;
                                                font-size:14px;
                                                line-height:22px;
                                                font-weight:700;
                                            ">
                                                Keeping your account secure
                                            </h3>

                                            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">

                                                <tr>
                                                    <td valign="top" width="20"
                                                        style="
                                                            color:#2563eb;
                                                            font-size:15px;
                                                            line-height:22px;
                                                        ">
                                                        &#8226;
                                                    </td>

                                                    <td style="
                                                        padding-bottom:10px;
                                                        color:#334155;
                                                        font-size:13px;
                                                        line-height:22px;
                                                    ">
                                                        If you didn't request a password
                                                        reset, you can safely ignore this email.
                                                    </td>
                                                </tr>

                                                <tr>
                                                    <td valign="top" width="20"
                                                        style="
                                                            color:#2563eb;
                                                            font-size:15px;
                                                            line-height:22px;
                                                        ">
                                                        &#8226;
                                                    </td>

                                                    <td style="
                                                        color:#334155;
                                                        font-size:13px;
                                                        line-height:22px;
                                                    ">
                                                        For your security, never share this
                                                        password reset link with anyone.
                                                    </td>
                                                </tr>

                                            </table>

                                        </td>
                                    </tr>

                                </table>

                                <!-- ================= SIGNATURE ================= -->

                                <p style="
                                    margin:30px 0 5px;
                                    color:#475569;
                                    font-size:14px;
                                    line-height:22px;
                                ">
                                    Stay healthy, stay secure.
                                </p>

                                <p style="
                                    margin:0;
                                    color:#0f172a;
                                    font-size:14px;
                                    line-height:22px;
                                    font-weight:700;
                                ">
                                    The Tarevia Team
                                </p>

                            </td>
                        </tr>

                        <!-- ================= FOOTER ================= -->

                        <tr>
                            <td align="center" bgcolor="#102747"
                                style="
                                    padding:28px 24px;
                                    background-color:#102747;
                                    border-radius:0 0 15px 15px;
                                ">

                                <h3 style="
                                    margin:0;
                                    color:#ffffff;
                                    font-size:25px;
                                    font-weight:700;
                                    line-height:34px;
                                    letter-spacing:-0.8px;
                                ">
                                    Tarevia<span style="color:#60a5fa;">.</span>
                                </h3>

                                <p style="
                                    margin:6px 0 20px;
                                    color:#bfdbfe;
                                    font-size:12px;
                                    line-height:20px;
                                ">
                                    Healthcare, made accessible.
                                </p>

                                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">

                                    <tr>
                                        <td style="
                                            border-top:1px solid #304563;
                                            padding-top:20px;
                                            text-align:center;
                                        ">

                                            <p style="
                                                margin:0 0 8px;
                                                color:#cbd5e1;
                                                font-size:12px;
                                                line-height:20px;
                                            ">
                                                &copy; ${new Date().getFullYear()} Tarevia.
                                                All rights reserved.
                                            </p>

                                            <p style="
                                                margin:0;
                                                color:#94a3b8;
                                                font-size:11px;
                                                line-height:19px;
                                            ">
                                                This is an automated email.
                                                Please do not reply.
                                            </p>

                                        </td>
                                    </tr>

                                </table>

                            </td>
                        </tr>

                    </table>

                    <!-- ================= BOTTOM BRANDING ================= -->

                    <p style="
                        margin:22px 0 0;
                        color:#64748b;
                        font-size:11px;
                        line-height:18px;
                        text-align:center;
                    ">
                        Tarevia Healthcare Platform
                    </p>

                </td>
            </tr>

        </table>

    </body>
    </html>
    `
    );

};

const resetPassword = async (token: string | null, payload: { email?: string, password: string }, user?: { email: string }) => {
    let userEmail: string;

    // Case 1: Token-based reset (from forgot password email)
    if (token) {
        const decodedToken = jwtHelper.verifyToken(token, config.JWT.RESET_PASS_SECRET as Secret)

        if (!decodedToken) {
            throw new ApiError(httpStatus.FORBIDDEN, "Invalid or expired reset token!")
        }

        // Verify email from token matches the email in payload
        if (payload.email && decodedToken.email !== payload.email) {
            throw new ApiError(httpStatus.FORBIDDEN, "Email mismatch! Invalid reset request.")
        }

        userEmail = decodedToken.email;
    }
    // Case 2: Authenticated user with needPasswordChange (newly created admin/doctor)
    else if (user && user.email) {
        const authenticatedUser = await prisma.user.findUnique({
            where: {
                email: user.email
            }
        });

        if (!authenticatedUser) {
            throw new ApiError(httpStatus.BAD_REQUEST, "User not exists")
        }

        userEmail = user.email;
    }
    else {
        throw new ApiError(httpStatus.BAD_REQUEST, "Invalid request. Either provide a valid token or be authenticated.")
    }

    // hash password
    const password = await bcrypt.hash(payload.password, Number(config.bcryptSalt));

    // update into database
    await prisma.user.update({
        where: {
            email: userEmail
        },
        data: {
            password,
        }
    })
};


export const AuthService = {
    login,
    getMe,
    refreshToken,
    resetPassword,
    forgotPassword,
    changePassword,
}