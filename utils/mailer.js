import nodemailer from 'nodemailer';

let transporter = null;

function getTransporter() {
  if (transporter) return transporter;

  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS ? process.env.SMTP_PASS.replace(/\s+/g, '') : ''; // Remove any spaces from app password

  if (!user || !pass) {
    return null;
  }

  transporter = nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true, // Use SSL
    auth: {
      user,
      pass,
    },
  });

  return transporter;
}

/**
 * Send a 6-digit OTP to the given email address.
 */
export async function sendOtpEmail(to, otp, reset = false) {
  const mail = getTransporter();

  if (!mail) {
    console.warn('⚠️ SMTP_USER or SMTP_PASS not set in backend/.env. Email delivery is unavailable.');
    if (!reset && process.env.NODE_ENV !== 'production') console.log('[READIFY] Registration code:', otp);
    // If SMTP is not yet configured, we don't throw an error in development so testing works,
    // but we notify in the log.
    return { sent: false, reason: 'SMTP not configured' };
  }

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #0a0a0a; color: #ffffff; margin: 0; padding: 24px; }
        .card { max-width: 480px; margin: 0 auto; background: #141414; border: 1px solid #262626; border-radius: 16px; padding: 40px 32px; text-align: center; }
        .logo { font-size: 32px; font-weight: 800; color: #f5693c; text-decoration: none; display: inline-block; margin-bottom: 8px; letter-spacing: -0.5px; }
        .tagline { color: #888888; font-size: 14px; margin-bottom: 32px; }
        .content { background: #1a1a1a; border-radius: 12px; padding: 28px 20px; margin-bottom: 24px; border: 1px solid #333333; }
        .title { color: #e5e5e5; font-size: 15px; margin-bottom: 16px; }
        .otp-box { background: #f5693c; color: #ffffff; font-size: 36px; font-weight: 800; overflow-wrap: anywhere; letter-spacing: 2px; padding: 16px 28px; border-radius: 10px; display: inline-block; font-family: monospace; }
        .expiry { color: #888888; font-size: 13px; margin-top: 18px; margin-bottom: 0; }
        .footer { color: #666666; font-size: 12px; line-height: 1.5; }
      </style>
    </head>
    <body>
      <div class="card">
        <div class="logo">readify</div>
        <div class="tagline">Your AI-Powered Digital Library</div>
        <div class="content">
          <div class="title">Here is your verification code to ${reset ? 'reset your password' : 'create your account'}:</div>
          <div class="otp-box">${otp}</div>
          <p class="expiry">This code will expire in <strong>10 minutes</strong>.</p>
        </div>
        <div class="footer">
          If you didn't request this code, you can safely ignore this email.<br>
          © ${new Date().getFullYear()} Readify. All rights reserved.
        </div>
      </div>
    </body>
    </html>
  `;

  try {
    const info = await mail.sendMail({
      from: `"Readify Support" <${process.env.SMTP_USER}>`,
      to: to.trim(),
      replyTo: process.env.SMTP_USER,
      subject: `Readify verification code: ${otp}`,
      text: `Your Readify verification code is: ${otp}. This code expires in 10 minutes.`,
      html,
      headers: {
        'X-Priority': '1',
        'Importance': 'high',
      },
    });
    console.log(`✅ Real email sent successfully to ${to} (Message ID: ${info.messageId})`);
    return { sent: true, messageId: info.messageId };
  } catch (error) {
    console.error('❌ Failed to send real email via Gmail SMTP:', error.message);
    throw new Error(`Email sending failed: ${error.message}`);
  }
}
