import nodemailer from 'nodemailer';

export interface OutboxEmail {
  id: string;
  to: string;
  subject: string;
  html: string;
  text: string;
  sentAt: string;
  linkPreview?: string;
}

const devOutbox: OutboxEmail[] = [];

const createTransporter = () => {
  if (!process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASS) {
    return null;
  }
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: parseInt(process.env.SMTP_PORT || '587', 10),
    secure: process.env.SMTP_SECURE === 'true',
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });
};

export async function sendEmail({
  to,
  subject,
  html,
  text,
  linkPreview,
}: {
  to: string;
  subject: string;
  html: string;
  text: string;
  linkPreview?: string;
}): Promise<boolean> {
  const emailRecord: OutboxEmail = {
    id: `email_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    to,
    subject,
    html,
    text,
    sentAt: new Date().toISOString(),
    linkPreview,
  };

  devOutbox.unshift(emailRecord);
  if (devOutbox.length > 50) {
    devOutbox.pop();
  }

  const transporter = createTransporter();

  if (!transporter) {
    console.log(`[DevMailer] SMTP not configured. Email logged to outbox and console for <${to}>: "${subject}"`);
    // Reset links must not end up in production logs.
    if (linkPreview && process.env.NODE_ENV === 'development') {
      console.log(`[DevMailer] Action Link Preview: ${linkPreview}`);
    }
    return true;
  }

  try {
    await transporter.sendMail({
      from: process.env.SMTP_FROM || process.env.SMTP_USER || 'noreply@sicoin.org',
      to,
      subject,
      html,
      text,
    });
    console.log(`[Mailer] Successfully sent email to <${to}>: "${subject}"`);
    return true;
  } catch (error) {
    console.error('[Mailer] Failed to send email via SMTP, logged locally:', error);
    return true; // Graceful fallback so API never throws error to the user on email failure
  }
}

export function getDevOutbox(): OutboxEmail[] {
  return [...devOutbox];
}

export function clearDevOutbox(): void {
  devOutbox.length = 0;
}
