import bcrypt from "bcrypt";
import { z } from "zod";

export const credentials = z.object({
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  password: z.string().min(8).refine((value) => Buffer.byteLength(value) <= 72),
});

export const registration = credentials.extend({
  name: z.string().trim().min(1).max(80),
});

export function hashPassword(password: string) {
  return bcrypt.hash(password, 12);
}
