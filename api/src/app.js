const express = require("express");
const helmet = require("helmet");
const cookieParser = require("cookie-parser");
const { authRoutes, requireUser } = require("./auth");
const routes = require("./routes");
const tracking = require("./tracking");

function createApp({ secureCookies = false, demoEmail } = {}) {
  const app = express();
  app.set("trust proxy", 1);
  app.use(helmet({ crossOriginResourcePolicy: false }));
  app.use(express.json({ limit: "100kb" }));
  app.use(cookieParser());

  app.get("/api/health", (req, res) => res.json({ ok: true }));
  app.use("/api/t", tracking);
  app.use("/api/auth", authRoutes({ secureCookies, demoEmail }));
  app.use("/api", requireUser, routes);

  app.use((req, res) => res.status(404).json({ message: "Not found" }));
  app.use((error, req, res, next) => {
    if (error.name === "ValidationError") {
      const [field] = Object.keys(error.errors);
      return res.status(400).json({ message: `Check the ${field}` });
    }
    if (error.code === 11000) return res.status(409).json({ message: "That already exists" });
    if (error.name === "MulterError") return res.status(400).json({ message: "The file is too large (2 MB at most)" });
    if (error.type === "entity.parse.failed") return res.status(400).json({ message: "Invalid request" });
    console.error(error);
    res.status(500).json({ message: "Something went wrong" });
  });
  return app;
}

module.exports = { createApp };
