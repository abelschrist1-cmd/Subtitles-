import { afterEach, describe, expect, it } from "vitest";
import { decryptCredentials, encryptCredentials } from "./credential-vault.js";

const original = process.env.CREDENTIAL_ENCRYPTION_KEY;

afterEach(() => {
  if (original === undefined) delete process.env.CREDENTIAL_ENCRYPTION_KEY;
  else process.env.CREDENTIAL_ENCRYPTION_KEY = original;
});

describe("credential vault", () => {
  it("round-trips provider keys without storing plaintext", () => {
    process.env.CREDENTIAL_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
    const keys = { openSubtitlesApiKey: "os-secret", subdlApiKey: "subdl-secret" };
    const envelope = encryptCredentials(keys);
    expect(envelope).not.toContain("os-secret");
    expect(envelope).not.toContain("subdl-secret");
    expect(decryptCredentials(envelope)).toEqual(keys);
  });

  it("rejects modified ciphertext", () => {
    process.env.CREDENTIAL_ENCRYPTION_KEY = Buffer.alloc(32, 9).toString("base64");
    const envelope = encryptCredentials({ subdlApiKey: "secret" });
    const parts = envelope.split(".");
    parts[3] = Buffer.from("tampered").toString("base64url");
    expect(() => decryptCredentials(parts.join("."))).toThrow();
  });

  it("rejects invalid key lengths", () => {
    process.env.CREDENTIAL_ENCRYPTION_KEY = "too-short";
    expect(() => encryptCredentials({ subdlApiKey: "secret" })).toThrow(/32 bytes/);
  });
});
