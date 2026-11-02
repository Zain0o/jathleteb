import { randomUUID } from "node:crypto";
import { z } from "zod";
import { openDatabase } from "./db.mjs";
import { passwordHash } from "./security.mjs";
const email = z.string().email().parse(process.env.COACH_EMAIL).toLowerCase();
const password = z.string().min(16).max(128).parse(process.env.COACH_PASSWORD);
const db = await openDatabase({
  url: process.env.DATABASE_URL,
  schema: process.env.DATABASE_SCHEMA,
});
try {
  await db.query(
    "INSERT INTO users(id,email,name,password_hash,role,verified) VALUES($1,$2,$3,$4,'coach',true)",
    [
      randomUUID(),
      email,
      process.env.COACH_NAME ?? "Josh",
      await passwordHash(password),
    ],
  );
  console.log("Coach account created. Sign in through /learn/login.");
} finally {
  await db.close();
}
