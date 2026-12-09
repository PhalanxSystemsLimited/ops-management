import { SMTP_FROM, SMTP_HOST, SMTP_PASS, SMTP_PORT, SMTP_USER } from 'astro:env/server';
import { PUBLIC_APP_NAME } from 'astro:env/client';
import nodemailer, { type Transporter } from 'nodemailer';

let transporter: Transporter | null = null;

/** Email is enabled once SMTP_HOST, SMTP_USER and SMTP_PASS are set. */
export function emailConfigured(): boolean {
  return Boolean(SMTP_HOST && SMTP_USER && SMTP_PASS);
}

function getTransporter(): Transporter {
  if (!transporter) {
    const port = SMTP_PORT ?? 465;
    transporter = nodemailer.createTransport({
      host: SMTP_HOST,
      port,
      secure: port === 465,
      auth: { user: SMTP_USER, pass: SMTP_PASS },
      pool: true,
      maxConnections: 3,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
    });
  }
  return transporter;
}

export interface Mail {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export async function sendMail(mail: Mail): Promise<void> {
  const from = SMTP_FROM?.trim() || `"${PUBLIC_APP_NAME}" <${SMTP_USER}>`;
  await getTransporter().sendMail({ from, ...mail });
}
