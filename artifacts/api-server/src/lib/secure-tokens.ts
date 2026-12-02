import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

// Signed OAuth state and encrypted token storage for third-party connections (Spotify).
// Uses the same secrets as the YouTube integration: SESSION_SECRET (or JWT_SECRET) signs the
// state, TOKEN_ENCRYPTION_KEY (or ENCRYPTION_KEY, falling back to the signing secret) encrypts
// refresh tokens with AES-256-GCM.

const STATE_TTL_MS = 10 * 60 * 1000;

export class SecureTokenError extends Error {}

function signingSecret(): string {
  const secret = process.env.SESSION_SECRET?.trim() || process.env.JWT_SECRET?.trim();
  if (!secret) throw new SecureTokenError("SESSION_SECRET must be set");
  return secret;
}

function encryptionKey(): Buffer {
  const raw = process.env.TOKEN_ENCRYPTION_KEY?.trim() || process.env.ENCRYPTION_KEY?.trim() || signingSecret();
  const decoded = Buffer.from(raw, "base64");
  return decoded.length === 32 ? decoded : createHash("sha256").update(raw, "utf8").digest();
}

function sign(encoded: string): string {
  return createHmac("sha256", signingSecret()).update(encoded).digest("base64url");
}

export type OAuthState = { flow: string; accountId: string; redirectUri: string };

export function createOAuthState(state: OAuthState): string {
  const encoded = Buffer.from(
    JSON.stringify({ v: 1, ...state, issuedAt: Date.now(), nonce: randomBytes(12).toString("base64url") }),
    "utf8",
  ).toString("base64url");
  return `${encoded}.${sign(encoded)}`;
}

// Verifies signature, flow and age. Throws SecureTokenError on anything unexpected.
export function parseOAuthState(raw: string, flow: string): OAuthState {
  const [encoded, signature] = raw.split(".");
  if (!encoded || !signature) throw new SecureTokenError("Invalid OAuth state");
  const actual = Buffer.from(signature);
  const expected = Buffer.from(sign(encoded));
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    throw new SecureTokenError("Invalid OAuth state");
  }
  let payload: { v?: number; flow?: string; accountId?: string; redirectUri?: string; issuedAt?: number };
  try {
    payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
  } catch {
    throw new SecureTokenError("Invalid OAuth state");
  }
  if (
    payload.v !== 1 ||
    payload.flow !== flow ||
    typeof payload.accountId !== "string" ||
    typeof payload.redirectUri !== "string" ||
    typeof payload.issuedAt !== "number" ||
    Date.now() - payload.issuedAt > STATE_TTL_MS
  ) {
    throw new SecureTokenError("Expired or invalid OAuth state");
  }
  return { flow, accountId: payload.accountId, redirectUri: payload.redirectUri };
}

export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString("base64url");
}

export function decryptSecret(encrypted: string): string {
  const payload = Buffer.from(encrypted, "base64url");
  if (payload.length < 29) throw new SecureTokenError("Stored token is invalid");
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), payload.subarray(0, 12));
  decipher.setAuthTag(payload.subarray(12, 28));
  return Buffer.concat([decipher.update(payload.subarray(28)), decipher.final()]).toString("utf8");
}
