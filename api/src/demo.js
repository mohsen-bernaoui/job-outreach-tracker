const bcrypt = require("bcryptjs");
const { User, Company, Template } = require("./models");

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
  if (await User.exists({ email })) return;
  const owner = await User.create({ email, senderName: "Demo Applicant", passwordHash: await bcrypt.hash(password, 12) });
  await Company.insertMany(
    COMPANIES.map(([name, city, position]) => ({
      owner: owner._id,
      name,
      city,
      position,
      email: `jobs@${name.toLowerCase().replace(/[^a-z]+/g, "-")}.example.com`,
    })),
  );
  await Template.create({
    owner: owner._id,
    name: "First contact",
    subject: "{{position}} application: {{sender}}",
    body:
      "Hello,\n\nI would like to apply for a {{position}} role at {{company}} in {{city}}. " +
      "I would be glad to share my resume and talk whenever suits you.\n\n{{sender}}",
  });
}

module.exports = { seedDemo };
