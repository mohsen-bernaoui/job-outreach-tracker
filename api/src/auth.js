const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { rateLimit } = require("express-rate-limit");
const { prisma } = require("./db");

const COOKIE = "session";

function session(res, user, secure) {
  const token = jwt.sign({ sub: user.id }, process.env.JWT_SECRET, { expiresIn: "12h" });
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: "strict", secure, maxAge: 12 * 3600 * 1000 });
  res.json({ email: user.email });
}

async function requireUser(req, res, next) {
  try {
    const { sub } = jwt.verify(req.cookies[COOKIE], process.env.JWT_SECRET, { algorithms: ["HS256"] });
    // The password hash and the resume are only loaded where they are used.
    req.user = await prisma.user.findUnique({ where: { id: sub }, omit: { passwordHash: true, resumeData: true } });
  } catch {
    req.user = null;
  }
  if (!req.user) return res.status(401).json({ message: "Please sign in" });
  next();
}

function authRoutes({ secureCookies, demoEmail }) {
  const router = express.Router();
  const limit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false });

  router.post("/register", limit, async (req, res) => {
    const email = String(req.body?.email ?? "").trim().toLowerCase();
    const password = String(req.body?.password ?? "");
    if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(email)) return res.status(400).json({ message: "Enter a valid email" });
    if (password.length < 10) return res.status(400).json({ message: "Use at least 10 characters for the password" });
    if (await prisma.user.findUnique({ where: { email } })) return res.status(409).json({ message: "That email already has an account" });
    const passwordHash = await bcrypt.hash(password, 12);
    session(res, await prisma.user.create({ data: { email, passwordHash } }), secureCookies);
  });

  router.post("/login", limit, async (req, res) => {
    const email = String(req.body?.email ?? "").trim().toLowerCase();
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user || !(await bcrypt.compare(String(req.body?.password ?? ""), user.passwordHash))) {
      return res.status(401).json({ message: "Wrong email or password" });
    }
    session(res, user, secureCookies);
  });

  router.post("/demo", limit, async (req, res) => {
    const user = demoEmail && (await prisma.user.findUnique({ where: { email: demoEmail } }));
    if (!user) return res.status(404).json({ message: "The demo account is not enabled" });
    session(res, user, secureCookies);
  });

  router.post("/logout", (req, res) => res.clearCookie(COOKIE).status(204).end());
  return router;
}

module.exports = { authRoutes, requireUser };
