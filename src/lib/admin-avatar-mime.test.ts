import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const helperSource = readFileSync(
  resolve(process.cwd(), "expo-app/src/lib/admin-avatar-mime.js"),
  "utf8",
).replace(/^export /gm, "");
const getSupportedAvatarMimeType = new Function(
  helperSource + "\nreturn getSupportedAvatarMimeType;",
)() as (mimeType: string | null | undefined) => string | null;

describe("getSupportedAvatarMimeType", () => {
  it.each(["image/jpeg", "image/png", "image/webp"] as const)(
    "accepts %s",
    (mimeType) => {
      expect(getSupportedAvatarMimeType(mimeType)).toBe(mimeType);
    },
  );

  it.each(["image/gif", "image/svg+xml", "application/octet-stream", "", null, undefined])(
    "rejects unsupported MIME type %s",
    (mimeType) => {
      expect(getSupportedAvatarMimeType(mimeType)).toBeNull();
    },
  );
});
