import { database } from "./database.js";

try {
  const rows = await database.$queryRaw<{ name: string }[]>`SELECT current_database() AS name`;
  console.log(`Connected to PostgreSQL database "${rows[0].name}" through Prisma.`);
} finally {
  await database.$disconnect();
}
