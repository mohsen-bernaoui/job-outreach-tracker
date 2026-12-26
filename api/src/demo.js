const bcrypt = require("bcryptjs");
const { prisma } = require("./db");

// Made-up companies on the reserved example domain.
const COMPANIES = [
  ["Northwind Labs", "Tunis", "Java developer"],
  ["Blue Harbor Software", "Sfax", "Full stack developer"],
  ["Cedar Analytics", "Sousse", "Back end developer"],
  ["Lumen Studio", "Tunis", "Front end developer"],
  ["Atlas Cloudworks", "Ariana", "DevOps intern"],
  ["Meridian Health IT", "Tunis", "Spring Boot developer"],
  ["Quartz Commerce", "Nabeul", "Node.js developer"],
  ["Orbit Mobility", "Monastir", "Angular developer"],
];

async function seedDemo(email, password) {
  if (await prisma.user.findUnique({ where: { email } })) return;
  const passwordHash = await bcrypt.hash(password, 12);
  // Nested writes run in one transaction: the account never appears half filled.
  await prisma.user.create({
    data: {
      email,
      senderName: "Demo Applicant",
      passwordHash,
      companies: {
        create: COMPANIES.map(([name, city, position]) => ({
          name,
          city,
          position,
          email: `jobs@${name.toLowerCase().replace(/[^a-z]+/g, "-")}.example.com`,
        })),
      },
      templates: {
        create: {
          name: "First contact",
          subject: "{{position}} application: {{sender}}",
          body:
            "Hello,\n\nI would like to apply for a {{position}} role at {{company}} in {{city}}. " +
            "I would be glad to share my resume and talk whenever suits you.\n\n{{sender}}",
        },
      },
    },
  });
}

module.exports = { seedDemo };
