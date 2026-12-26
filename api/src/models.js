const mongoose = require("mongoose");

const { Schema, model } = mongoose;
const ref = (name) => ({ type: Schema.Types.ObjectId, ref: name, required: true });

const User = model(
  "User",
  new Schema({
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    senderName: { type: String, default: "", trim: true, maxlength: 80 },
    dailyLimit: { type: Number, default: 20, min: 1, max: 100 },
    resume: { filename: String, data: Buffer },
  }),
);

const STATUSES = ["new", "queued", "sent", "opened", "replied", "opted_out"];

const companySchema = new Schema(
  {
    owner: ref("User"),
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      match: [/^[^\s@<>,;]+@[^\s@<>,;]+\.[a-z]{2,}$/i, "is not a valid address"],
    },
    city: { type: String, default: "", trim: true, maxlength: 80 },
    position: { type: String, default: "", trim: true, maxlength: 120 },
    status: { type: String, enum: STATUSES, default: "new" },
    campaign: { type: Schema.Types.ObjectId, ref: "Campaign" },
  },
  { timestamps: true },
);
companySchema.index({ owner: 1, email: 1 }, { unique: true });

const Template = model(
  "Template",
  new Schema(
    {
      owner: ref("User"),
      name: { type: String, required: true, trim: true, maxlength: 80 },
      subject: { type: String, required: true, trim: true, maxlength: 160 },
      body: { type: String, required: true, maxlength: 10000 },
    },
    { timestamps: true },
  ),
);

const Campaign = model(
  "Campaign",
  new Schema(
    {
      owner: ref("User"),
      name: { type: String, required: true, trim: true, maxlength: 80 },
      // Copied from the template, so later edits never change a campaign already under way.
      subject: { type: String, required: true },
      body: { type: String, required: true },
      status: { type: String, enum: ["paused", "running", "done"], default: "paused" },
    },
    { timestamps: true },
  ),
);

const messageSchema = new Schema(
  {
    owner: ref("User"),
    campaign: ref("Campaign"),
    company: ref("Company"),
    // Unguessable, because the open pixel and the opt-out link are public.
    token: { type: String, required: true, unique: true },
    status: { type: String, enum: ["queued", "sending", "sent", "failed", "cancelled"], default: "queued" },
    attempts: { type: Number, default: 0 },
    error: String,
    sentAt: Date,
    openedAt: Date,
  },
  { timestamps: true },
);
messageSchema.index({ campaign: 1, company: 1 }, { unique: true });
messageSchema.index({ owner: 1, sentAt: 1 });

module.exports = {
  User,
  Company: model("Company", companySchema),
  Template,
  Campaign,
  Message: model("Message", messageSchema),
  STATUSES,
};
