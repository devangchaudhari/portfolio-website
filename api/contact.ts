import nodemailer from 'nodemailer';
import { z } from 'zod';

const contactSchema = z.object({
  name: z
    .string()
    .min(2, { message: 'Name must contain at least 2 characters' })
    .max(100, { message: 'Name cannot exceed 100 characters' })
    .trim(),
  email: z
    .string()
    .email({ message: 'Please provide a valid email address' })
    .max(200, { message: 'Email cannot exceed 200 characters' })
    .trim()
    .toLowerCase(),
  subject: z
    .string()
    .min(5, { message: 'Subject must contain at least 5 characters' })
    .max(200, { message: 'Subject cannot exceed 200 characters' })
    .trim(),
  message: z
    .string()
    .min(20, { message: 'Message must be at least 20 characters' })
    .max(3000, { message: 'Message cannot exceed 3000 characters' })
    .trim(),
  website: z.string().optional(),
});

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').replace(/"/g, "'").trim();
}

export async function POST(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json(
      { success: false, error: 'Invalid JSON request body.' },
      { status: 400 }
    );
  }

  const parsed = contactSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      {
        success: false,
        error: parsed.error.issues[0]?.message ?? 'Validation failed.',
        issues: parsed.error.issues.map((issue) => ({
          field: issue.path.join('.'),
          message: issue.message,
        })),
      },
      { status: 400 }
    );
  }

  const data = parsed.data;

  // Honeypot trap for automated spam bots
  if (data.website && data.website.trim().length > 0) {
    console.warn('Contact honeypot triggered; discarding spam submission.');
    return Response.json({
      success: true,
      message: 'Thank you for your message. I will review it shortly.',
    });
  }

  const smtpHost = process.env.SMTP_HOST?.trim();
  const smtpPort = Number.parseInt(process.env.SMTP_PORT || '587', 10);
  const smtpSecure = process.env.SMTP_SECURE === 'true';
  const smtpUser = process.env.SMTP_USER?.trim();
  const smtpPass = process.env.SMTP_PASS;
  const emailFrom = process.env.EMAIL_FROM?.trim() || smtpUser || 'noreply@devangchaudhari.dev';
  const recipientEmail =
    process.env.RECIPIENT_EMAIL?.trim() || 'devangchaudhari2003@gmail.com';

  if (!smtpHost || !smtpUser || !smtpPass) {
    console.error('Contact API missing SMTP configuration (SMTP_HOST, SMTP_USER, or SMTP_PASS).');
    return Response.json(
      {
        success: false,
        error: `Email service is not configured yet. Please email me directly at ${recipientEmail}.`,
      },
      { status: 503 }
    );
  }

  const transporter = nodemailer.createTransport({
    host: smtpHost,
    port: Number.isFinite(smtpPort) ? smtpPort : 587,
    secure: smtpSecure,
    auth: {
      user: smtpUser,
      pass: smtpPass,
    },
  });

  const safeNameHeader = sanitizeHeaderValue(data.name);
  const safeSubjectHeader = sanitizeHeaderValue(data.subject);
  const safeNameHtml = escapeHtml(data.name);
  const safeEmailHtml = escapeHtml(data.email);
  const safeSubjectHtml = escapeHtml(data.subject);
  const safeMessageHtml = escapeHtml(data.message);

  const notificationMail = {
    from: `"${safeNameHeader} via Portfolio" <${emailFrom}>`,
    to: recipientEmail,
    replyTo: data.email,
    subject: `[Portfolio Inquiry] ${safeSubjectHeader}`,
    text: `New contact submission from Devang's Portfolio Website:\n\nName: ${data.name}\nEmail: ${data.email}\nSubject: ${data.subject}\n\nMessage:\n${data.message}\n\nTimestamp: ${new Date().toISOString()}`,
    html: `
      <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 8px;">
        <h2 style="color: #0f172a; margin-top: 0;">New Portfolio Contact Message</h2>
        <p><strong>From:</strong> ${safeNameHtml} (&lt;<a href="mailto:${safeEmailHtml}">${safeEmailHtml}</a>&gt;)</p>
        <p><strong>Subject:</strong> ${safeSubjectHtml}</p>
        <hr style="border: 0; border-top: 1px solid #e2e8f0; margin: 20px 0;" />
        <div style="background-color: #f8fafc; padding: 15px; border-radius: 6px; white-space: pre-wrap; font-size: 14px; line-height: 1.6;">${safeMessageHtml}</div>
        <p style="font-size: 12px; color: #64748b; margin-top: 25px;">Delivered by Devang Chaudhari's Portfolio API.</p>
      </div>
    `,
  };

  const confirmationMail = {
    from: `"Devang Chaudhari" <${emailFrom}>`,
    to: data.email,
    subject: 'Thank you for reaching out — Devang Chaudhari',
    text: `Hi ${data.name},\n\nThank you for reaching out through my portfolio website. I have received your message regarding "${data.subject}" and will review it promptly.\n\nI typically respond within 24 hours.\n\nBest regards,\nDevang Chaudhari\nSoftware Engineer | Pune, India\nhttps://portfolio-website-devangchaudhari.vercel.app`,
  };

  try {
    await transporter.sendMail(notificationMail);
  } catch (error) {
    console.error('Failed to send contact notification email:', error);
    return Response.json(
      {
        success: false,
        error: `Failed to deliver your message right now. Please try again or email me directly at ${recipientEmail}.`,
      },
      { status: 500 }
    );
  }

  // Send confirmation auto-reply without failing the request if it bounces
  try {
    await transporter.sendMail(confirmationMail);
  } catch (error) {
    console.error('Failed to send confirmation auto-reply email:', error);
  }

  return Response.json({
    success: true,
    message: "Message delivered successfully! I will get back to you within 24 hours.",
    deliveryMode: 'smtp_live',
  });
}
