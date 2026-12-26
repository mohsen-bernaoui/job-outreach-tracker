// Needs PostgreSQL: DATABASE_URL, or the local outreach_test database. Its tables are emptied.
const test = require("node:test");
const path = require("node:path");
const { execSync } = require("node:child_process");
const assert = require("node:assert/strict");

process.env.JWT_SECRET = "test-secret";
process.env.DATABASE_URL ??= "postgresql://postgres:postgres@127.0.0.1:5432/outreach_test";
const { createApp } = require("../src/app");
const { tick, recover } = require("../src/sender");
const { prisma } = require("../src/db");

const companyStatus = async (id) => (await prisma.company.findUnique({ where: { id } })).status;

let server;
let base;
const sent = [];
const transport = { sendMail: async (mail) => void sent.push(mail) };
const broken = { sendMail: async () => { throw new Error("mailbox unavailable"); } };

async function call(cookie, method, path, body) {
  const form = body instanceof FormData;
  const response = await fetch(base + path, {
    method,
    headers: { ...(cookie && { cookie }), ...(body && !form && { "content-type": "application/json" }) },
    body: form ? body : body && JSON.stringify(body),
  });
  const text = await response.text();
  return {
    status: response.status,
    cookie: response.headers.get("set-cookie")?.split(";")[0],
    body: response.headers.get("content-type")?.includes("json") ? JSON.parse(text) : text,
  };
}

const file = (content, name) => {
  const form = new FormData();
  form.append("file", new Blob([content]), name);
  return form;
};

const signUp = async (email) =>
  (await call(null, "POST", "/api/auth/register", { email, password: "long-enough-1" })).cookie;

/** A campaign for `count` fresh companies. */
async function campaign(cookie, count, tag) {
  const ids = [];
  for (let i = 0; i < count; i++) {
    ids.push((await call(cookie, "POST", "/api/companies", { name: `${tag} ${i}`, email: `${tag}${i}@example.com` })).body.id);
  }
  const template = (await call(cookie, "POST", "/api/templates", { name: "t", subject: "Hi {{company}}", body: "<b>{{company}}</b>" })).body;
  const created = await call(cookie, "POST", "/api/campaigns", { name: tag, templateId: template.id, companyIds: ids });
  await call(cookie, "POST", `/api/campaigns/${created.body.id}/start`);
  return { id: created.body.id, ids, templateId: template.id };
}

test.before(async () => {
  // The same database the tests use, so the two can never point at different ones.
  execSync("npx prisma migrate deploy", { cwd: path.join(__dirname, ".."), stdio: "ignore" });
  await prisma.$executeRawUnsafe("TRUNCATE users CASCADE");
  server = createApp().listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  server.close();
  await prisma.$disconnect();
});

test.beforeEach(async () => {
  sent.length = 0;
  await prisma.campaign.updateMany({ data: { status: "paused" } });
});

test("accounts: short passwords, duplicates and wrong passwords are refused", async () => {
  const register = (email, password) => call(null, "POST", "/api/auth/register", { email, password });
  assert.equal((await register("a@example.com", "short")).status, 400);
  assert.equal((await register("a@example.com", "long-enough-1")).status, 200);
  assert.equal((await register("A@example.com", "long-enough-1")).status, 409);
  assert.equal((await call(null, "POST", "/api/auth/login", { email: "a@example.com", password: "nope" })).status, 401);
  assert.equal((await call(null, "GET", "/api/companies")).status, 401);
  assert.equal((await call(null, "POST", "/api/auth/demo")).status, 404);
});

test("one account never sees or touches another's records", async () => {
  const mine = await signUp("owner@example.com");
  const other = await signUp("other@example.com");
  const company = (await call(mine, "POST", "/api/companies", { name: "Private", email: "p@example.com" })).body;
  assert.deepEqual((await call(other, "GET", "/api/companies")).body, []);
  assert.equal((await call(other, "DELETE", `/api/companies/${company.id}`)).status, 404);
  assert.equal((await call(other, "PATCH", `/api/companies/${company.id}`, { status: "replied" })).status, 404);
  const template = (await call(other, "POST", "/api/templates", { name: "t", subject: "s", body: "b" })).body;
  const stolen = await call(other, "POST", "/api/campaigns", { name: "x", templateId: template.id, companyIds: [company.id] });
  assert.equal(stolen.status, 400);
});

test("CSV import counts duplicates and names the bad lines", async () => {
  const cookie = await signUp("csv@example.com");
  const csv = "Name,Email,City\nOne,one@example.com,Tunis\nTwo,not-an-address,Sfax\nOne again,ONE@example.com,\n";
  const result = await call(cookie, "POST", "/api/companies/import", file(csv, "list.csv"));
  assert.deepEqual(result.body, { added: 1, duplicates: 1, rejected: [3] });
});

test("only a real PDF is accepted as the resume", async () => {
  const cookie = await signUp("cv@example.com");
  assert.equal((await call(cookie, "PUT", "/api/me/resume", file("<html>", "cv.pdf"))).status, 400);
  assert.equal((await call(cookie, "PUT", "/api/me/resume", file("x".repeat(3e6), "cv.pdf"))).status, 400);
  assert.equal((await call(cookie, "PUT", "/api/me/resume", file("%PDF-1.4 sample", "cv.pdf"))).status, 204);
  assert.equal((await call(cookie, "GET", "/api/me")).body.resume, "cv.pdf");
  await campaign(cookie, 1, "attach");
  await tick(transport, "http://x.test");
  assert.equal(sent[0].attachments[0].content.toString(), "%PDF-1.4 sample");
});

test("the daily limit holds", async () => {
  const cookie = await signUp("limit@example.com");
  await call(cookie, "PATCH", "/api/me", { dailyLimit: 2 });
  await campaign(cookie, 4, "limit");
  for (let i = 0; i < 4; i++) await tick(transport, "http://x.test");
  assert.equal(sent.length, 2);
});

test("the daily limit holds when several senders run at once", async () => {
  const cookie = await signUp("parallel@example.com");
  await call(cookie, "PATCH", "/api/me", { dailyLimit: 2 });
  await campaign(cookie, 6, "parallel");
  await Promise.all(Array.from({ length: 8 }, () => tick(transport, "http://x.test")));
  assert.equal(sent.length, 2);
});

test("a campaign with no one new to contact is not saved", async () => {
  const cookie = await signUp("empty@example.com");
  const { ids, templateId } = await campaign(cookie, 1, "empty");
  const before = (await call(cookie, "GET", "/api/campaigns")).body;
  const again = await call(cookie, "POST", "/api/campaigns", { name: "again", templateId, companyIds: ids });
  assert.equal(again.status, 400);
  assert.deepEqual((await call(cookie, "GET", "/api/campaigns")).body, before);
  assert.equal(before[0].total, 1);
});

test("nobody gets the same message twice", async () => {
  const cookie = await signUp("twice@example.com");
  const { ids, templateId } = await campaign(cookie, 3, "twice");
  await Promise.all([1, 2, 3, 4, 5].map(() => tick(transport, "http://x.test")));
  for (let i = 0; i < 4; i++) await tick(transport, "http://x.test");
  assert.equal(sent.length, 3);
  assert.equal(new Set(sent.map((mail) => mail.to)).size, 3);
  const again = await call(cookie, "POST", "/api/campaigns", { name: "again", templateId, companyIds: ids });
  assert.equal(again.status, 400);
});

test("names are filled in and escaped; opening and opting out are recorded", async () => {
  const cookie = await signUp("track@example.com");
  const { ids } = await campaign(cookie, 1, "track");
  await tick(transport, "http://x.test");
  const [mail] = sent;
  assert.equal(mail.subject, "Hi track 0");
  assert.match(mail.html, /&#60;b&#62;track 0/);

  const token = /unsubscribe\/([\w-]+)/.exec(mail.text)[1];
  await call(null, "GET", `/api/t/open/${token}`);
  assert.equal(await companyStatus(ids[0]), "opened");
  // Following the link alone changes nothing; the button does.
  await call(null, "GET", `/api/t/unsubscribe/${token}`);
  assert.equal(await companyStatus(ids[0]), "opened");
  await call(null, "POST", `/api/t/unsubscribe/${token}`);
  assert.equal(await companyStatus(ids[0]), "opted_out");
  assert.equal((await call(cookie, "PATCH", `/api/companies/${ids[0]}`, { status: "replied" })).status, 404);
});

test("a failing address is tried three times, then reported", async () => {
  const cookie = await signUp("fail@example.com");
  const { id } = await campaign(cookie, 1, "fail");
  for (let i = 0; i < 5; i++) await tick(broken, "http://x.test");
  const message = await prisma.message.findFirst({ where: { campaignId: id } });
  assert.equal(message.status, "failed");
  assert.equal(message.attempts, 3);
});

test("a message interrupted mid-send is not sent again by itself", async () => {
  const cookie = await signUp("crash@example.com");
  const { id } = await campaign(cookie, 1, "crash");
  await prisma.message.updateMany({ where: { campaignId: id }, data: { status: "sending" } });
  await recover();
  await tick(transport, "http://x.test");
  assert.equal(sent.length, 0);
});
