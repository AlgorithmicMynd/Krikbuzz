import { database } from "../database.js";
import { Prisma } from "../generated/prisma/client.js";

export const demoId = "demo";

const lineups = [
  {
    name: "Mumbai Waves",
    names: ["Arjun Rao", "Kabir Shah", "Dev Nair", "Ravi Sen", "Harsh Mehta", "Amir Khan",
      "Nikhil Das", "Aadi Roy", "Jai Patel", "Neil Dutt", "Rohan Bhat"],
  },
  {
    name: "Delhi Kites",
    names: ["Rishi Kale", "Veer Sethi", "Kunal Raj", "Vikram Pai", "Ishan Lal", "Yash Rana",
      "Sahil Dev", "Milan Pal", "Aman Gill", "Krish Bose", "Rajat Jain"],
  },
];

export async function ensureMatch(id: string) {
  if (await database.match.findUnique({ where: { id } })) return;

  try {
    await database.match.create({
      data: {
        id,
        teams: {
          create: lineups.map(({ name, names }, index) => ({
            name,
            batOrder: index + 1,
            players: { create: names.map((name, position) => ({ name, position })) },
          })),
        },
        cycles: { create: { cycle: 1, innings: { create: { number: 1 } } } },
      },
    });
  } catch (error) {
    // Another API process may have created the whole fixture during startup.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002"
      && await database.match.findUnique({ where: { id } })) return;
    throw error;
  }
}
