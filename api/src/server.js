const mongoose = require("mongoose");
const nodemailer = require("nodemailer");
const { createApp } = require("./app");
const { tick, recover } = require("./sender");
const { seedDemo } = require("./demo");

const {
  MONGO_URI = "mongodb://127.0.0.1:27017/outreach",
  SMTP_URL = "smtp://127.0.0.1:1025",
  PUBLIC_URL = "http://localhost:4700",
  PORT = 4000,
  SEND_INTERVAL_SECONDS = 60,
  DEMO_PASSWORD,
  SECURE_COOKIES,
} = process.env;
const demoEmail = DEMO_PASSWORD ? "demo@outreach.local" : undefined;

async function main() {
  if (!process.env.JWT_SECRET) throw new Error("Set JWT_SECRET");
  await mongoose.connect(MONGO_URI);
  await recover();
  if (demoEmail) await seedDemo(demoEmail, DEMO_PASSWORD);

  const transport = nodemailer.createTransport(SMTP_URL);
  // One message per campaign per interval keeps the pace a mail provider accepts.
  let busy = false;
  setInterval(async () => {
    if (busy) return;
    busy = true;
    await tick(transport, PUBLIC_URL).catch((error) => console.error("Sending failed:", error.message));
    busy = false;
  }, Number(SEND_INTERVAL_SECONDS) * 1000);

  createApp({ demoEmail, secureCookies: SECURE_COOKIES === "true" }).listen(PORT, () => console.log(`API on ${PORT}`));
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
