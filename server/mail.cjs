"use strict";
const nodemailer = require("nodemailer");

function gmailOptions(address, password) {
  const pass = password.replace(/\s/g, "");
  if (!/^[a-z0-9.]+@gmail\.com$/i.test(address) || !/^[a-zA-Z0-9]{16}$/.test(pass))
    throw Error("Check Gmail address and 16-character app password");
  return {
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: { user: address, pass },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 20000,
    disableFileAccess: true,
    disableUrlAccess: true,
  };
}

function mailDelivery(env) {
  const { SMTP_URL, MAIL_FROM, GMAIL_ADDRESS, GMAIL_APP_PASSWORD } = env;
  if (!SMTP_URL && !MAIL_FROM && !GMAIL_APP_PASSWORD) return;
  if (GMAIL_APP_PASSWORD && (SMTP_URL || MAIL_FROM)) throw Error("Choose one SMTP configuration");
  if (!GMAIL_APP_PASSWORD && (!SMTP_URL || !MAIL_FROM))
    throw Error("Configure SMTP_URL and MAIL_FROM together");
  const transport = nodemailer.createTransport(
    GMAIL_APP_PASSWORD ? gmailOptions(GMAIL_ADDRESS, GMAIL_APP_PASSWORD) : SMTP_URL,
  );
  const from = GMAIL_APP_PASSWORD ? { name: "Dreamers’ Stage", address: GMAIL_ADDRESS } : MAIL_FROM;
  return ({ to, subject, url }) =>
    transport.sendMail({
      from,
      to,
      subject,
      text: [subject, "", url, "", "직접 요청하지 않았다면 링크를 열지 말고 이 메일을 삭제하세요."].join(
        "\n",
      ),
    });
}
module.exports = { gmailOptions, mailDelivery };
