import { credentials, hashPassword } from "./auth/credentials.js";
import { database } from "./database.js";

async function seedAdmin() {
  const input = credentials.safeParse({
    email: process.env.ADMIN_EMAIL,
    password: process.env.ADMIN_PASSWORD,
  });
  if (!input.success || input.data.password === "replace_admin_password") {
    throw new Error("Set a valid ADMIN_EMAIL and private ADMIN_PASSWORD before seeding.");
  }

  const { email, password } = input.data;
  const existing = await database.user.findUnique({ where: { email } });
  if (existing) {
    if (existing.role !== "admin") {
      throw new Error("A fan already owns ADMIN_EMAIL. Choose a different admin email.");
    }
    console.log("Administrator already exists.");
    return;
  }

  await database.user.create({
    data: { email, name: "Match admin", role: "admin", passwordHash: await hashPassword(password) },
  });
  console.log("Administrator created.");
}

try {
  await seedAdmin();
} finally {
  await database.$disconnect();
}
