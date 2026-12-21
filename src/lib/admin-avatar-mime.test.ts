import { describe, expect, it } from "vitest";
import { getSupportedAvatarMimeType } from "../../expo-app/src/lib/admin-avatar-mime.js";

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
