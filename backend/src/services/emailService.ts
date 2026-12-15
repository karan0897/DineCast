import nodemailer from 'nodemailer';
import { env } from '../config/env.js';

export function isEmailConfigured(): boolean {
  return Boolean(env.gmailUser && env.gmailAppPassword);
}

export async function sendRegistrationOtp(email: string, otp: string): Promise<void> {
  if (!isEmailConfigured()) {
    throw new Error('Gmail SMTP is not configured');
  }

  const transporter = nodemailer.createTransport({
    host: env.smtpHost,
    port: env.smtpPort,
    secure: env.smtpPort === 465,
    auth: {
      user: env.gmailUser,
      pass: env.gmailAppPassword,
    },
  });

  await transporter.sendMail({
    from: `DineCast <${env.gmailUser}>`,
    to: email,
    subject: 'Your DineCast verification code',
    text: `Your DineCast verification code is ${otp}. It expires in 10 minutes. If you did not request this code, you can ignore this email.`,
    html: `<div style="font-family:Arial,sans-serif;color:#35261f;max-width:520px;margin:auto;padding:28px;border:1px solid #e7dfd4;border-radius:16px"><div style="font-size:12px;letter-spacing:2px;text-transform:uppercase;color:#a34f35;font-weight:bold">DineCast</div><h1 style="font-size:22px;margin:18px 0 8px">Verify your email</h1><p style="color:#6f6259">Enter this code to finish creating your student account:</p><div style="font-size:32px;letter-spacing:8px;font-weight:bold;background:#f6f0e7;padding:16px;text-align:center;border-radius:12px">${otp}</div><p style="font-size:13px;color:#6f6259">This code expires in 10 minutes. If you did not request it, you can ignore this email.</p></div>`,
  });
}
