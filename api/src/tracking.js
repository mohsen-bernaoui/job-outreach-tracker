// Public on purpose: these are the links inside the emails.
const express = require("express");
const { Company, Message } = require("./models");

const PIXEL = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");
const router = express.Router();

router.get("/open/:token", async (req, res) => {
  const message = await Message.findOneAndUpdate(
    { token: req.params.token, status: "sent", openedAt: null },
    { openedAt: new Date() },
  );
  if (message) await Company.updateOne({ _id: message.company, status: "sent" }, { status: "opened" });
  res.set("Cache-Control", "no-store").type("gif").send(PIXEL);
});

const page = (content) =>
  `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">` +
  `<title>Email preferences</title><body style="font-family:system-ui;max-width:28rem;margin:4rem auto;padding:0 1rem">${content}`;

// A button, not an automatic opt-out: mail scanners follow links.
router.get("/unsubscribe/:token", async (req, res) => {
  if (!(await Message.exists({ token: req.params.token }))) return res.status(404).send(page("<h1>Link not found</h1>"));
  res.send(page(`<h1>Stop these emails?</h1><form method="post"><button>Do not contact me again</button></form>`));
});

router.post("/unsubscribe/:token", async (req, res) => {
  const message = await Message.findOne({ token: req.params.token });
  if (!message) return res.status(404).send(page("<h1>Link not found</h1>"));
  await Company.updateOne({ _id: message.company }, { status: "opted_out" });
  await Message.updateMany({ company: message.company, status: "queued" }, { status: "cancelled" });
  res.send(page("<h1>Done</h1><p>You will not be contacted again.</p>"));
});

module.exports = router;
