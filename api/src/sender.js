const { User, Company, Campaign, Message } = require("./models");
const { buildMessage } = require("./mail");

const MAX_ATTEMPTS = 3;
const startOfDay = () => new Date(new Date().setHours(0, 0, 0, 0));

/** Messages that count against today's limit, including those being sent right now. */
const usedToday = (owner) =>
  Message.countDocuments({ owner, $or: [{ sentAt: { $gte: startOfDay() } }, { status: "sending" }] });

async function sendNext(campaign, transport, publicUrl) {
  const user = await User.findById(campaign.owner);
  if ((await usedToday(user._id)) >= user.dailyLimit) return false;

  // Claiming is one atomic update, so two workers can never send the same message.
  const message = await Message.findOneAndUpdate(
    { campaign: campaign._id, status: "queued" },
    { status: "sending" },
    { sort: { attempts: 1, createdAt: 1 }, returnDocument: "after" },
  );
  if (!message) {
    const open = await Message.exists({ campaign: campaign._id, status: { $in: ["queued", "sending"] } });
    if (!open) await Campaign.updateOne({ _id: campaign._id, status: "running" }, { status: "done" });
    return false;
  }

  const company = await Company.findById(message.company);
  if (!company || company.status === "opted_out") {
    await Message.updateOne({ _id: message._id }, { status: "cancelled" });
    return false;
  }

  try {
    await transport.sendMail(buildMessage({ campaign, company, user, message, publicUrl }));
  } catch (error) {
    const attempts = message.attempts + 1;
    const status = attempts >= MAX_ATTEMPTS ? "failed" : "queued";
    await Message.updateOne({ _id: message._id }, { status, attempts, error: String(error.message).slice(0, 200) });
    return false;
  }
  await Message.updateOne({ _id: message._id }, { status: "sent", sentAt: new Date(), $unset: { error: 1 } });
  await Company.updateOne({ _id: company._id, status: "queued" }, { status: "sent" });
  return true;
}

/** Sends at most one message for every running campaign. */
async function tick(transport, publicUrl) {
  let sent = 0;
  for (const campaign of await Campaign.find({ status: "running" })) {
    if (await sendNext(campaign, transport, publicUrl)) sent += 1;
  }
  return sent;
}

// A crash mid-send leaves a message "sending". It may have gone out, so it is never retried by itself.
const recover = () =>
  Message.updateMany({ status: "sending" }, { status: "failed", error: "Interrupted; it may have been sent" });

module.exports = { tick, recover, usedToday };
