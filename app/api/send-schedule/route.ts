import { isSuperAdminEmail } from '@/lib/config/super-admins';
import { createRouteHandlerClient } from '@supabase/auth-helpers-nextjs';
import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import nodemailer from 'nodemailer';
import { Resend } from 'resend';
import { exec } from 'child_process';
import fs from 'fs';
import path from 'path';

/**
 * Sanitizes staff name to create a safe file name across platforms (especially Windows).
 */
const sanitizeFileName = (name: string): string => {
  return name.replace(/[\/\\:\*\?"<>\|]/g, '').replace(/\s+/g, '_');
};

/**
 * Automates the local Windows Outlook Desktop App via a helper PowerShell COM script.
 */
async function sendViaOutlook(
  toEmail: string,
  subject: string,
  htmlContent: string,
  pdfBase64?: string,
  staffName?: string
): Promise<void> {
  const scratchDir = path.join(process.cwd(), 'scratch');
  if (!fs.existsSync(scratchDir)) {
    fs.mkdirSync(scratchDir, { recursive: true });
  }

  const uniqueId = `${Date.now()}_${Math.random().toString(36).substring(7)}`;
  const jsonPath = path.join(scratchDir, `mail_${uniqueId}.json`);
  const cleanStaffName = sanitizeFileName(staffName || 'staff');
  const pdfPath = pdfBase64 ? path.join(scratchDir, `schedule_${cleanStaffName}_${uniqueId}.pdf`) : '';

  try {
    // Write PDF file if present
    if (pdfBase64) {
      fs.writeFileSync(pdfPath, Buffer.from(pdfBase64, 'base64'));
    }

    // Write parameters to a temporary JSON file to avoid shell command escaping limits
    const config = {
      toEmail,
      subject,
      htmlContent,
      pdfPath
    };
    fs.writeFileSync(jsonPath, JSON.stringify(config, null, 2), 'utf8');

    const scriptPath = path.join(process.cwd(), 'lib', 'utils', 'send-outlook.ps1');

    await new Promise<void>((resolve, reject) => {
      // Execute the PowerShell automation helper
      const cmd = `powershell -NoProfile -ExecutionPolicy Bypass -File "${scriptPath}" -JsonPath "${jsonPath}"`;
      exec(cmd, (error, stdout, stderr) => {
        if (error) {
          console.error('Outlook automation execution error:', error);
          reject(new Error(stderr.trim() || error.message || 'PowerShell script execution failed'));
        } else if (stdout.includes('SUCCESS')) {
          resolve();
        } else {
          reject(new Error(stdout.trim() || 'PowerShell script completed without SUCCESS indicator'));
        }
      });
    });
  } finally {
    // Ensure all temporary files are cleaned up immediately
    if (fs.existsSync(jsonPath)) {
      try { fs.unlinkSync(jsonPath); } catch {}
    }
    if (pdfPath && fs.existsSync(pdfPath)) {
      try { fs.unlinkSync(pdfPath); } catch {}
    }
  }
}

export async function POST(request: NextRequest) {
  try {
const supabaseAuth = createRouteHandlerClient({ cookies });
    const { data: { session } } = await supabaseAuth.auth.getSession();
    const email = session?.user?.email?.toLowerCase();
    if (!session || !isSuperAdminEmail(email)) {
      return NextResponse.json({ error: 'Unauthorized Access. Super Administrators only.' }, { status: 403 });
    }

    const { toEmail, subject, htmlContent, pdfBase64, staffName } = await request.json();

    if (!toEmail) {
      return NextResponse.json({ error: 'Recipient email is required' }, { status: 400 });
    }

    const resendApiKey = process.env.RESEND_API_KEY;
    const resendFromEmail = process.env.RESEND_FROM_EMAIL || 'Session Master <session.master@mtechsquare.com>';

    // SMTP Credentials from environment variables
    const smtpHost = process.env.SMTP_HOST || 'smtp.gmail.com';
    const smtpPort = parseInt(process.env.SMTP_PORT || '465', 10);
    const smtpUser = process.env.SMTP_USER;
    const smtpPass = process.env.SMTP_PASS;
    const smtpFromName = process.env.SMTP_FROM_NAME || 'Session Master';

    // Determine email driver:
    // 1. Explicit EMAIL_DRIVER in environment ('resend' | 'outlook' | 'smtp')
    // 2. Default to 'resend' if RESEND_API_KEY is configured
    // 3. Fallback to 'outlook' if on Windows without SMTP credentials
    // 4. Default to 'smtp'
    let emailDriver = process.env.EMAIL_DRIVER;
    if (!emailDriver) {
      if (resendApiKey) {
        emailDriver = 'resend';
      } else if (process.platform === 'win32' && (!smtpUser || !smtpPass)) {
        emailDriver = 'outlook';
      } else {
        emailDriver = 'smtp';
      }
    }

    console.log(`[ESMS Mailer] Routing email to driver [${emailDriver}] for recipient [${toEmail}]`);

    if (emailDriver === 'resend') {
      if (!resendApiKey) {
        return NextResponse.json({ 
          error: 'RESEND_API_KEY is not configured on the server. Please add RESEND_API_KEY to your environment or .env.local file.' 
        }, { status: 500 });
      }

      const resend = new Resend(resendApiKey);

      const attachments = pdfBase64 ? [
        {
          filename: `schedule_${sanitizeFileName(staffName || 'staff')}.pdf`,
          content: Buffer.from(pdfBase64, 'base64'),
          contentType: 'application/pdf'
        }
      ] : undefined;

      const { data, error } = await resend.emails.send({
        from: resendFromEmail,
        to: [toEmail],
        subject: subject || `Exam Supervision Schedule - ${staffName || ''}`,
        html: htmlContent,
        attachments: attachments
      });

      if (error) {
        console.error('[Resend Error]', error);
        return NextResponse.json({ 
          error: error.message || 'Resend delivery failed' 
        }, { status: 500 });
      }

      return NextResponse.json({ success: true, messageId: data?.id, driver: 'resend' });

    } else if (emailDriver === 'outlook') {
      if (process.platform !== 'win32') {
        throw new Error('Outlook COM automation driver is only supported on Windows server environments.');
      }
      await sendViaOutlook(toEmail, subject, htmlContent, pdfBase64, staffName);
      return NextResponse.json({ success: true, driver: 'outlook' });

    } else {
      // SMTP Driver using Nodemailer
      if (!smtpUser || !smtpPass) {
        return NextResponse.json({ 
          error: 'SMTP credentials are not configured on the server. Please set SMTP_USER and SMTP_PASS in your environment or .env.local file.' 
        }, { status: 500 });
      }

      const secure = smtpPort === 465;
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: secure,
        auth: {
          user: smtpUser,
          pass: smtpPass
        },
        // Certificates are verified by default. Set SMTP_ALLOW_INVALID_CERT=true
        // only for a mail server with a self-signed certificate.
        tls: {
          rejectUnauthorized: process.env.SMTP_ALLOW_INVALID_CERT !== 'true'
        }
      });

      const info = await transporter.sendMail({
        from: `"${smtpFromName}" <${smtpUser}>`,
        to: toEmail,
        subject: subject || `Exam Supervision Schedule - ${staffName || ''}`,
        html: htmlContent,
        attachments: pdfBase64 ? [
          {
            filename: `schedule_${sanitizeFileName(staffName || 'staff')}.pdf`,
            content: Buffer.from(pdfBase64, 'base64'),
            contentType: 'application/pdf'
          }
        ] : undefined
      });

      return NextResponse.json({ success: true, messageId: info.messageId, driver: 'smtp' });
    }

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('Email API Error:', error);
    return NextResponse.json({ error: error.message || 'Failed to send email' }, { status: 500 });
  }
}
