// Public on purpose: these are the links inside the emails.
const express = require("express");
const { prisma } = require("./db");

const PIXEL = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");
const router = express.Router();

router.get("/open/:token", async (req, res) => {
  const [message] = await prisma.message.updateManyAndReturn({
    where: { token: req.params.token, status: "sent", openedAt: null },
    data: { openedAt: new Date() },
  });
  if (message) {
    await prisma.company.updateMany({ where: { id: message.companyId, status: "sent" }, data: { status: "opened" } });
  }
  res.set("Cache-Control", "no-store").type("gif").send(PIXEL);
});

const page = (content) =>
  `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">` +
  `<title>Email preferences</title><body style="font-family:system-ui;max-width:28rem;margin:4rem auto;padding:0 1rem">${content}`;

const find = (token) => prisma.message.findUnique({ where: { token } });

// A button, not an automatic opt-out: mail scanners follow links.
router.get("/unsubscribe/:token", async (req, res) => {
  if (!(await find(req.params.token))) return res.status(404).send(page("<h1>Link not found</h1>"));
  res.send(page(`<h1>Stop these emails?</h1><form method="post"><button>Do not contact me again</button></form>`));
});

router.post("/unsubscribe/:token", async (req, res) => {
  const message = await find(req.params.token);
  if (!message) return res.status(404).send(page("<h1>Link not found</h1>"));
  await prisma.$transaction([
    prisma.company.update({ where: { id: message.companyId }, data: { status: "opted_out" } }),
    prisma.message.updateMany({
      where: { companyId: message.companyId, status: "queued" },
      data: { status: "cancelled" },
    }),
  ]);
  res.send(page("<h1>Done</h1><p>You will not be contacted again.</p>"));
});

module.exports = router;
