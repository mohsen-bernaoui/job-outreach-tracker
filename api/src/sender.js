const { prisma } = require("./db");
const { buildMessage } = require("./mail");

const MAX_ATTEMPTS = 3;
const startOfDay = () => new Date(new Date().setHours(0, 0, 0, 0));

/** Messages that count against today's limit, including those being sent right now. */
const usedToday = (db, ownerId) =>
  db.message.count({ where: { ownerId, OR: [{ sentAt: { gte: startOfDay() } }, { status: "sending" }] } });

/** Takes the next message of a campaign, if today's limit still allows one. */
const claim = (campaign) =>
  prisma.$transaction(async (tx) => {
    // The lock on the owner's row makes "count, then claim" one step, so parallel senders cannot pass the limit.
    const [owner] = await tx.$queryRaw`
      SELECT daily_limit AS "dailyLimit" FROM users WHERE id = ${campaign.ownerId}::uuid FOR UPDATE`;
    if ((await usedToday(tx, campaign.ownerId)) >= owner.dailyLimit) return { limited: true };
    // SKIP LOCKED: a row someone else is working on is passed over, never taken twice.
    const [message] = await tx.$queryRaw`
      UPDATE messages SET status = 'sending'
      WHERE id = (SELECT id FROM messages WHERE campaign_id = ${campaign.id}::uuid AND status = 'queued'
                  ORDER BY attempts, created_at LIMIT 1 FOR UPDATE SKIP LOCKED)
      RETURNING id, company_id AS "companyId", token, attempts`;
    return { message };
  });

async function sendNext(campaign, transport, publicUrl) {
  const { limited, message } = await claim(campaign);
  if (limited) return false;
  if (!message) {
    const open = await prisma.message.count({
      where: { campaignId: campaign.id, status: { in: ["queued", "sending"] } },
    });
    if (!open) {
      await prisma.campaign.updateMany({ where: { id: campaign.id, status: "running" }, data: { status: "done" } });
    }
    return false;
  }

  const update = (data) => prisma.message.update({ where: { id: message.id }, data });
  const company = await prisma.company.findUnique({ where: { id: message.companyId } });
  if (!company || company.status === "opted_out") {
    await update({ status: "cancelled" });
    return false;
  }

  try {
    const user = await prisma.user.findUnique({ where: { id: campaign.ownerId } });
    await transport.sendMail(buildMessage({ campaign, company, user, message, publicUrl }));
  } catch (error) {
    const attempts = message.attempts + 1;
    const status = attempts >= MAX_ATTEMPTS ? "failed" : "queued";
    await update({ status, attempts, error: String(error.message).slice(0, 200) });
    return false;
  }
  await update({ status: "sent", sentAt: new Date(), error: null });
  await prisma.company.updateMany({ where: { id: company.id, status: "queued" }, data: { status: "sent" } });
  return true;
}

/** Sends at most one message for every running campaign. */
async function tick(transport, publicUrl) {
  let sent = 0;
  for (const campaign of await prisma.campaign.findMany({ where: { status: "running" } })) {
    if (await sendNext(campaign, transport, publicUrl)) sent += 1;
  }
  return sent;
}

// A crash mid-send leaves a message "sending". It may have gone out, so it is never retried by itself.
const recover = () =>
  prisma.message.updateMany({
    where: { status: "sending" },
    data: { status: "failed", error: "Interrupted; it may have been sent" },
  });

module.exports = { tick, recover, usedToday };
