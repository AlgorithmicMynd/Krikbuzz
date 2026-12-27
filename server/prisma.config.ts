import { config } from "dotenv";
import { defineConfig, env } from "prisma/config";

config({ path: "../.env", quiet: true });

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { seed: "tsx --env-file-if-exists=../.env src/seed.ts" },
  datasource: { url: env("DATABASE_URL") },
});
