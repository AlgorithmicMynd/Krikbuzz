import { randomBytes } from "node:crypto";
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { parseEnv } from "node:util";

const template = readFileSync(".env.example", "utf8");
const defaults = template
  .replaceAll("replace_me", randomBytes(24).toString("hex"))
  .replace("replace_jwt_secret", randomBytes(32).toString("hex"))
  .replace("replace_admin_password", randomBytes(24).toString("hex"));

if (!existsSync(".env")) {
  writeFileSync(".env", defaults, { flag: "wx", mode: 0o600 });
} else {
  // A Phase 0 installation already has database credentials tied to its volume.
  const existing = parseEnv(readFileSync(".env", "utf8"));
  const values = parseEnv(defaults);
  const missing = ["JWT_SECRET", "ADMIN_EMAIL", "ADMIN_PASSWORD"].filter(
    (key) => !(key in existing),
  );
  if (missing.length) {
    const lines = missing.map((key) => `${key}=${values[key]}`);
    appendFileSync(".env", `\n${lines.join("\n")}\n`);
  }
}
