import { defineConfig } from "vitest/config";

process.loadEnvFile("../.env");
const url = new URL(process.env.DATABASE_URL ?? "");
if (!["127.0.0.1", "localhost"].includes(url.hostname)) {
  throw new Error("Integration tests require a local PostgreSQL database.");
}

export default defineConfig({
  test: { include: ["tests/**/*.test.ts"] },
});
