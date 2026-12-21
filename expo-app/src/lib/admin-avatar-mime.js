const SUPPORTED_AVATAR_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

export function getSupportedAvatarMimeType(mimeType) {
  return mimeType && SUPPORTED_AVATAR_MIME_TYPES.has(mimeType)
    ? mimeType
    : null;
}
