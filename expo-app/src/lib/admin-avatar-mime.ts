export type SupportedAvatarMimeType = "image/jpeg" | "image/png" | "image/webp";

const SUPPORTED_AVATAR_MIME_TYPES: ReadonlySet<string> = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

export function getSupportedAvatarMimeType(
  mimeType: string | null | undefined,
): SupportedAvatarMimeType | null {
  return mimeType && SUPPORTED_AVATAR_MIME_TYPES.has(mimeType)
    ? (mimeType as SupportedAvatarMimeType)
    : null;
}
