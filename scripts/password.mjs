import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const derive = promisify(scrypt);
const options = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };

export async function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const hash = await derive(password, salt, 64, options);
  return `scrypt:${salt}:${hash.toString("hex")}`;
}

export async function verifyPassword(password, stored) {
  const [, salt = "0".repeat(32), digest = "0".repeat(128)] =
    stored?.split(":") ?? [];
  const candidate = await derive(password, salt, 64, options);
  return (
    timingSafeEqual(candidate, Buffer.from(digest, "hex")) && Boolean(stored)
  );
}
