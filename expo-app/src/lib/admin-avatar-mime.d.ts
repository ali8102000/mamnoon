export type SupportedAvatarMimeType = "image/jpeg" | "image/png" | "image/webp";

export function getSupportedAvatarMimeType(
  mimeType: string | null | undefined,
): SupportedAvatarMimeType | null;
