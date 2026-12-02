import { afterEach, describe, expect, it, vi } from "vitest";
import { createOAuthState, decryptSecret, encryptSecret, parseOAuthState } from "../src/lib/secure-tokens";

describe("OAuth state", () => {
  afterEach(() => vi.useRealTimers());

  it("round-trips account and redirect", () => {
    const raw = createOAuthState({ flow: "spotify", accountId: "user_1", redirectUri: "mosaicbeats://auth/spotify" });
    expect(parseOAuthState(raw, "spotify")).toEqual({ flow: "spotify", accountId: "user_1", redirectUri: "mosaicbeats://auth/spotify" });
  });

  it("rejects a tampered payload", () => {
    const raw = createOAuthState({ flow: "spotify", accountId: "user_1", redirectUri: "mosaicbeats://x" });
    const [payload, signature] = raw.split(".");
    const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(payload, "base64url").toString()), accountId: "user_2" })).toString("base64url");
    expect(() => parseOAuthState(`${forged}.${signature}`, "spotify")).toThrow();
  });

  it("rejects another flow's state and expired state", () => {
    const raw = createOAuthState({ flow: "youtube", accountId: "user_1", redirectUri: "mosaicbeats://x" });
    expect(() => parseOAuthState(raw, "spotify")).toThrow();
    vi.useFakeTimers();
    const fresh = createOAuthState({ flow: "spotify", accountId: "user_1", redirectUri: "mosaicbeats://x" });
    vi.advanceTimersByTime(11 * 60 * 1000);
    expect(() => parseOAuthState(fresh, "spotify")).toThrow(/Expired/);
  });
});

describe("token encryption", () => {
  it("decrypts what it encrypts and detects tampering", () => {
    const sealed = encryptSecret("refresh-token-123");
    expect(sealed).not.toContain("refresh-token-123");
    expect(decryptSecret(sealed)).toBe("refresh-token-123");
    const bytes = Buffer.from(sealed, "base64url");
    bytes[bytes.length - 1] ^= 1;
    expect(() => decryptSecret(bytes.toString("base64url"))).toThrow();
  });
});
