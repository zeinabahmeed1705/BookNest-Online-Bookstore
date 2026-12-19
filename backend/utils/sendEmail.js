const nodemailer = require("nodemailer");

// Send an email through the SMTP server set in .env.
// Without SMTP_HOST, development prints the email to the server console
// instead (so the reset flow can be tested locally); production refuses.
let transporter = null;

const getTransporter = () => {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT) || 587,
      secure: process.env.SMTP_SECURE === "true", // true for port 465
      auth: process.env.SMTP_USER
        ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
        : undefined,
    });
  }

  return transporter;
};

const sendEmail = async ({ to, subject, text }) => {
  if (!process.env.SMTP_HOST) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("Email is not configured: set SMTP_HOST in .env");
    }

    console.log(
      `\n--- Email (not sent: SMTP_HOST is not set) ---\nTo: ${to}\nSubject: ${subject}\n\n${text}\n---\n`
    );
    return;
  }

  await getTransporter().sendMail({
    from: process.env.EMAIL_FROM || process.env.SMTP_USER,
    to,
    subject,
    text,
  });
};

module.exports = sendEmail;
