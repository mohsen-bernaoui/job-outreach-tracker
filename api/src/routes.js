const express = require("express");
const multer = require("multer");
const crypto = require("node:crypto");
const { isValidObjectId } = require("mongoose");
const { parse } = require("csv-parse/sync");
const { Company, Template, Campaign, Message, STATUSES } = require("./models");
const { usedToday } = require("./sender");

const MAX_ROWS = 500;
const upload = multer({ limits: { fileSize: 2 * 1024 * 1024, files: 1 } });
const pick = (body, keys) =>
  Object.fromEntries(keys.filter((key) => body?.[key] !== undefined).map((key) => [key, String(body[key])]));
const COMPANY_FIELDS = ["name", "email", "city", "position"];
const TEMPLATE_FIELDS = ["name", "subject", "body"];

const router = express.Router();

// A malformed id is simply not found.
router.param("id", (req, res, next, id) =>
  isValidObjectId(id) ? next() : res.status(404).json({ message: "Not found" }),
);

// Every query below carries the owner, so one account never sees another's records.
const mine = (req) => ({ owner: req.user._id });
const notFound = (res) => res.status(404).json({ message: "Not found" });

router.get("/me", (req, res) => {
  const { email, senderName, dailyLimit, resume } = req.user;
  res.json({ email, senderName, dailyLimit, resume: resume?.filename ?? null });
});

router.patch("/me", async (req, res) => {
  if (req.body?.senderName !== undefined) req.user.senderName = String(req.body.senderName);
  if (req.body?.dailyLimit !== undefined) req.user.dailyLimit = Number(req.body.dailyLimit);
  await req.user.save();
  res.status(204).end();
});

router.put("/me/resume", upload.single("file"), async (req, res) => {
  const file = req.file;
  if (!file || file.buffer.subarray(0, 5).toString() !== "%PDF-") {
    return res.status(400).json({ message: "Choose a PDF file, up to 2 MB" });
  }
  req.user.resume = { filename: file.originalname.replace(/[^\w.\- ]/g, "_").slice(-80), data: file.buffer };
  await req.user.save();
  res.status(204).end();
});

router.get("/overview", async (req, res) => {
  const [grouped, today, campaigns] = await Promise.all([
    Company.aggregate([{ $match: mine(req) }, { $group: { _id: "$status", count: { $sum: 1 } } }]),
    usedToday(req.user._id),
    Campaign.countDocuments({ ...mine(req), status: "running" }),
  ]);
  const counts = Object.fromEntries(STATUSES.map((status) => [status, 0]));
  for (const { _id, count } of grouped) counts[_id] = count;
  res.json({ counts, today, dailyLimit: req.user.dailyLimit, running: campaigns });
});

router.get("/companies", async (req, res) => {
  res.json(await Company.find(mine(req)).sort({ createdAt: -1 }).limit(2000));
});

router.post("/companies", async (req, res) => {
  res.status(201).json(await Company.create({ ...pick(req.body, COMPANY_FIELDS), ...mine(req) }));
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
      await Company.create({ ...pick(row, COMPANY_FIELDS), ...mine(req) });
      result.added += 1;
    } catch (error) {
      if (error.code === 11000) result.duplicates += 1;
      else if (error.name === "ValidationError") result.rejected.push(index + 2); // line in the file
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
  const company = await Company.findOneAndUpdate(
    // Opting out is final.
    { _id: req.params.id, ...mine(req), status: { $ne: "opted_out" } },
    { status },
    { returnDocument: "after" },
  );
  if (!company) return notFound(res);
  await Message.updateMany({ company: company._id, status: "queued" }, { status: "cancelled" });
  res.json(company);
});

router.delete("/companies/:id", async (req, res) => {
  const company = await Company.findOneAndDelete({ _id: req.params.id, ...mine(req) });
  if (!company) return notFound(res);
  await Message.deleteMany({ company: company._id });
  res.status(204).end();
});

router.get("/templates", async (req, res) => {
  res.json(await Template.find(mine(req)).sort({ createdAt: 1 }));
});

router.post("/templates", async (req, res) => {
  res.status(201).json(await Template.create({ ...pick(req.body, TEMPLATE_FIELDS), ...mine(req) }));
});

router.put("/templates/:id", async (req, res) => {
  const template = await Template.findOneAndUpdate(
    { _id: req.params.id, ...mine(req) },
    pick(req.body, TEMPLATE_FIELDS),
    { returnDocument: "after", runValidators: true },
  );
  return template ? res.json(template) : notFound(res);
});

router.get("/campaigns", async (req, res) => {
  const campaigns = await Campaign.find(mine(req)).sort({ createdAt: -1 }).lean();
  const stats = await Message.aggregate([
    { $match: mine(req) },
    {
      $group: {
        _id: "$campaign",
        total: { $sum: 1 },
        sent: { $sum: { $cond: [{ $eq: ["$status", "sent"] }, 1, 0] } },
        failed: { $sum: { $cond: [{ $eq: ["$status", "failed"] }, 1, 0] } },
        opened: { $sum: { $cond: [{ $gt: ["$openedAt", null] }, 1, 0] } },
      },
    },
  ]);
  const byId = new Map(stats.map((row) => [String(row._id), row]));
  res.json(campaigns.map((c) => ({ total: 0, sent: 0, failed: 0, opened: 0, ...byId.get(String(c._id)), ...c })));
});

router.post("/campaigns", async (req, res) => {
  const ids = Array.isArray(req.body?.companyIds) ? req.body.companyIds.filter(isValidObjectId) : [];
  const template = isValidObjectId(req.body?.templateId)
    ? await Template.findOne({ _id: req.body.templateId, ...mine(req) })
    : null;
  if (!template) return res.status(400).json({ message: "Choose a template" });

  const campaign = new Campaign({ ...pick(req.body, ["name"]), ...mine(req), subject: template.subject, body: template.body });
  await campaign.validate();
  // Only companies never contacted are taken, so nobody gets a second first email.
  await Company.updateMany({ _id: { $in: ids }, ...mine(req), status: "new" }, { status: "queued", campaign: campaign._id });
  const companies = await Company.find({ campaign: campaign._id }, "_id");
  if (!companies.length) return res.status(400).json({ message: "Choose at least one company you have not contacted" });

  await campaign.save();
  await Message.insertMany(
    companies.map((company) => ({
      ...mine(req),
      campaign: campaign._id,
      company: company._id,
      token: crypto.randomBytes(18).toString("base64url"),
    })),
  );
  res.status(201).json(campaign);
});

router.post("/campaigns/:id/:action", async (req, res) => {
  const status = { start: "running", pause: "paused" }[req.params.action];
  if (!status) return notFound(res);
  const campaign = await Campaign.findOneAndUpdate(
    { _id: req.params.id, ...mine(req), status: { $ne: "done" } },
    { status },
    { returnDocument: "after" },
  );
  return campaign ? res.json(campaign) : notFound(res);
});

module.exports = router;
