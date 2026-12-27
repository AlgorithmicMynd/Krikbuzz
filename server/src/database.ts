import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "./generated/prisma/client.js";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("Set DATABASE_URL in the root .env file.");
}

const adapter = new PrismaPg({ connectionString });
export const database = new PrismaClient({ adapter });
