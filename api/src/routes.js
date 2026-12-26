const express = require("express");
const multer = require("multer");
const crypto = require("node:crypto");
const { parse } = require("csv-parse/sync");
const { prisma, STATUSES, isDuplicate } = require("./db");
const { usedToday } = require("./sender");
const { Invalid, COMPANY, TEMPLATE, clean, text, isId } = require("./validate");

const MAX_ROWS = 500;
const upload = multer({ limits: { fileSize: 2 * 1024 * 1024, files: 1 } });

const router = express.Router();

// A malformed id is simply not found.
router.param("id", (req, res, next, id) => (isId(id) ? next() : notFound(res)));

// Every query below carries the owner, so one account never sees another's records.
const mine = (req) => ({ ownerId: req.user.id });
const notFound = (res) => res.status(404).json({ message: "Not found" });

router.get("/me", (req, res) => {
  const { email, senderName, dailyLimit, resumeFilename } = req.user;
  res.json({ email, senderName, dailyLimit, resume: resumeFilename });
});

router.patch("/me", async (req, res) => {
  const data = {};
  if (req.body?.senderName !== undefined) data.senderName = text(80)(String(req.body.senderName), "senderName");
  if (req.body?.dailyLimit !== undefined) {
    data.dailyLimit = Number(req.body.dailyLimit);
    if (!Number.isInteger(data.dailyLimit) || data.dailyLimit < 1 || data.dailyLimit > 100) {
      throw new Invalid("dailyLimit");
    }
  }
  await prisma.user.update({ where: { id: req.user.id }, data });
  res.status(204).end();
});

router.put("/me/resume", upload.single("file"), async (req, res) => {
  const file = req.file;
  if (!file || file.buffer.subarray(0, 5).toString() !== "%PDF-") {
    return res.status(400).json({ message: "Choose a PDF file, up to 2 MB" });
  }
  const resumeFilename = file.originalname.replace(/[^\w.\- ]/g, "_").slice(-80);
  await prisma.user.update({ where: { id: req.user.id }, data: { resumeFilename, resumeData: file.buffer } });
  res.status(204).end();
});

router.get("/overview", async (req, res) => {
  const [grouped, today, running] = await Promise.all([
    prisma.company.groupBy({ by: ["status"], where: mine(req), _count: true }),
    usedToday(prisma, req.user.id),
    prisma.campaign.count({ where: { ...mine(req), status: "running" } }),
  ]);
  const counts = Object.fromEntries(STATUSES.map((status) => [status, 0]));
  for (const { status, _count } of grouped) counts[status] = _count;
  res.json({ counts, today, dailyLimit: req.user.dailyLimit, running });
});

router.get("/companies", async (req, res) => {
  res.json(await prisma.company.findMany({ where: mine(req), orderBy: { createdAt: "desc" }, take: 2000 }));
});

router.post("/companies", async (req, res) => {
  res.status(201).json(await prisma.company.create({ data: { ...clean(COMPANY, req.body), ...mine(req) } }));
});

router.post("/companies/import", upload.single("file"), async (req, res) => {
  let rows;
  try {
    rows = parse(req.file.buffer, {
      columns: (header) => header.map((name) => name.trim().toLowerCase()),
      skip_empty_lines: true,
      trim: true,
      bom: true,
    });
  } catch {
    return res.status(400).json({ message: "Choose a CSV file with a header row: name,email,city,position" });
  }
  if (rows.length > MAX_ROWS) return res.status(400).json({ message: `Import up to ${MAX_ROWS} rows at a time` });

  const result = { added: 0, duplicates: 0, rejected: [] };
  for (const [index, row] of rows.entries()) {
    try {
      await prisma.company.create({ data: { ...clean(COMPANY, row), ...mine(req) } });
      result.added += 1;
    } catch (error) {
      if (isDuplicate(error)) result.duplicates += 1;
      else if (error instanceof Invalid) result.rejected.push(index + 2); // line in the file
      else throw error;
    }
  }
  res.json(result);
});

router.patch("/companies/:id", async (req, res) => {
  const status = req.body?.status;
  if (!["replied", "opted_out"].includes(status)) {
    return res.status(400).json({ message: "A company can be marked as replied or do not contact" });
  }
  const [company] = await prisma.company.updateManyAndReturn({
    // Opting out is final.
    where: { id: req.params.id, ...mine(req), status: { not: "opted_out" } },
    data: { status },
  });
  if (!company) return notFound(res);
  await prisma.message.updateMany({ where: { companyId: company.id, status: "queued" }, data: { status: "cancelled" } });
  res.json(company);
});

router.delete("/companies/:id", async (req, res) => {
  // Its messages go with it (ON DELETE CASCADE).
  const { count } = await prisma.company.deleteMany({ where: { id: req.params.id, ...mine(req) } });
  return count ? res.status(204).end() : notFound(res);
});

router.get("/templates", async (req, res) => {
  res.json(await prisma.template.findMany({ where: mine(req), orderBy: { createdAt: "asc" } }));
});

router.post("/templates", async (req, res) => {
  res.status(201).json(await prisma.template.create({ data: { ...clean(TEMPLATE, req.body), ...mine(req) } }));
});

router.put("/templates/:id", async (req, res) => {
  const [template] = await prisma.template.updateManyAndReturn({
    where: { id: req.params.id, ...mine(req) },
    data: clean(TEMPLATE, req.body),
  });
  return template ? res.json(template) : notFound(res);
});

router.get("/campaigns", async (req, res) => {
  res.json(await prisma.$queryRaw`
    SELECT c.id, c.name, c.status,
           count(m.id)::int AS total,
           count(*) FILTER (WHERE m.status = 'sent')::int AS sent,
           count(*) FILTER (WHERE m.status = 'failed')::int AS failed,
           count(m.opened_at)::int AS opened
    FROM campaigns c LEFT JOIN messages m ON m.campaign_id = c.id
    WHERE c.owner_id = ${req.user.id}::uuid
    GROUP BY c.id
    ORDER BY c.created_at DESC`);
});

router.post("/campaigns", async (req, res) => {
  const ids = Array.isArray(req.body?.companyIds) ? req.body.companyIds.filter(isId) : [];
  const template = isId(req.body?.templateId)
    ? await prisma.template.findFirst({ where: { id: req.body.templateId, ...mine(req) } })
    : null;
  if (!template) return res.status(400).json({ message: "Choose a template" });
  const name = text(80, { required: true })(String(req.body?.name ?? ""), "name");

  // One transaction: a campaign only ever exists together with its companies and their messages.
  const campaign = await prisma.$transaction(async (tx) => {
    const created = await tx.campaign.create({
      data: { ...mine(req), name, subject: template.subject, body: template.body },
    });
    // Only companies never contacted are taken, so nobody gets a second first email.
    const taken = await tx.company.updateManyAndReturn({
      where: { id: { in: ids }, ...mine(req), status: "new" },
      data: { status: "queued", campaignId: created.id },
      select: { id: true },
    });
    if (!taken.length) throw new Invalid("companies", "Choose at least one company you have not contacted");
    await tx.message.createMany({
      data: taken.map((company) => ({
        ...mine(req),
        campaignId: created.id,
        companyId: company.id,
        token: crypto.randomBytes(18).toString("base64url"),
      })),
    });
    return created;
  });
  res.status(201).json(campaign);
});

router.post("/campaigns/:id/:action", async (req, res) => {
  const status = { start: "running", pause: "paused" }[req.params.action];
  if (!status) return notFound(res);
  const [campaign] = await prisma.campaign.updateManyAndReturn({
    where: { id: req.params.id, ...mine(req), status: { not: "done" } },
    data: { status },
  });
  return campaign ? res.json(campaign) : notFound(res);
});

module.exports = router;
