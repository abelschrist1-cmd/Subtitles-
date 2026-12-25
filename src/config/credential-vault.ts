import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export interface ProviderCredentials {
  openSubtitlesApiKey?: string;
  subdlApiKey?: string;
}

const ALGORITHM = "aes-256-gcm";
const VERSION = "v1";

function encryptionKey(): Buffer {
  const raw = process.env.CREDENTIAL_ENCRYPTION_KEY;
  if (!raw) throw new Error("CREDENTIAL_ENCRYPTION_KEY is required to store provider credentials");

  const key = /^[0-9a-f]{64}$/i.test(raw)
    ? Buffer.from(raw, "hex")
    : Buffer.from(raw, "base64");

  if (key.length !== 32) {
    throw new Error("CREDENTIAL_ENCRYPTION_KEY must decode to exactly 32 bytes");
  }
  return key;
}

/** Encrypts BYOK credentials. The returned envelope is safe to persist, not to log. */
export function encryptCredentials(credentials: ProviderCredentials): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGORITHM, encryptionKey(), iv);
  const plaintext = Buffer.from(JSON.stringify(credentials), "utf8");
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [VERSION, iv.toString("base64url"), tag.toString("base64url"), ciphertext.toString("base64url")].join(".");
}

/** Decrypts a stored envelope. Authentication failures are deliberately fatal. */
export function decryptCredentials(envelope: string): ProviderCredentials {
  const [version, ivText, tagText, ciphertextText, extra] = envelope.split(".");
  if (version !== VERSION || !ivText || !tagText || !ciphertextText || extra) {
    throw new Error("Unsupported or malformed credential envelope");
  }

  const decipher = createDecipheriv(ALGORITHM, encryptionKey(), Buffer.from(ivText, "base64url"));
  decipher.setAuthTag(Buffer.from(tagText, "base64url"));
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(ciphertextText, "base64url")),
    decipher.final(),
  ]);
  const value: unknown = JSON.parse(plaintext.toString("utf8"));
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Invalid credential payload");
  }
  const input = value as Record<string, unknown>;
  return {
    ...(typeof input.openSubtitlesApiKey === "string" ? { openSubtitlesApiKey: input.openSubtitlesApiKey } : {}),
    ...(typeof input.subdlApiKey === "string" ? { subdlApiKey: input.subdlApiKey } : {}),
  };
}
