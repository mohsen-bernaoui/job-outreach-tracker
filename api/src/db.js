const { PrismaClient, CompanyStatus } = require("@prisma/client");
const { PrismaPg } = require("@prisma/adapter-pg");

const connectionString = process.env.DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:5432/outreach";
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

const STATUSES = Object.values(CompanyStatus);
const isDuplicate = (error) => error?.code === "P2002";

module.exports = { prisma, STATUSES, isDuplicate };
