import * as ImageManipulator from "expo-image-manipulator";
import type * as ImagePicker from "expo-image-picker";

export type CompressedPickedImage = {
  uri: string;
  mimeType: string;
  extension: string;
  base64?: string;
};

function sourceFormat(asset: ImagePicker.ImagePickerAsset) {
  const mimeType = asset.mimeType ?? "image/jpeg";
  const extension = mimeType === "image/png" ? "png" : mimeType === "image/webp" ? "webp" : mimeType === "image/gif" ? "gif" : "jpg";
  return { mimeType, extension };
}

/**
 * Resize and encode a picked image as WebP before uploading it.
 * If the native encoder is unavailable for a particular image, preserve the
 * original URI and MIME type rather than blocking a legitimate upload.
 */
export async function compressPickedImage(
  asset: ImagePicker.ImagePickerAsset,
  options: { maxDimension?: number; quality?: number; includeBase64?: boolean; preserveGif?: boolean } = {},
): Promise<CompressedPickedImage> {
  const maxDimension = options.maxDimension ?? 1600;
  const quality = options.quality ?? 0.78;
  const fallback = sourceFormat(asset);
  if (asset.mimeType === "image/gif" && options.preserveGif !== false) return { uri: asset.uri, ...fallback, ...(options.includeBase64 && asset.base64 ? { base64: asset.base64 } : {}) };

  try {
    const actions: ImageManipulator.Action[] = [];
    const width = asset.width;
    const height = asset.height;
    if (width > maxDimension || height > maxDimension) {
      actions.push({
        resize: width >= height
          ? { width: maxDimension, height: Math.max(1, Math.round(height * maxDimension / width)) }
          : { width: Math.max(1, Math.round(width * maxDimension / height)), height: maxDimension },
      });
    }
    const optimized = await ImageManipulator.manipulateAsync(
      asset.uri,
      actions,
      { compress: quality, format: ImageManipulator.SaveFormat.WEBP, base64: options.includeBase64 === true },
    );
    return { uri: optimized.uri, mimeType: "image/webp", extension: "webp", ...(optimized.base64 ? { base64: optimized.base64 } : {}) };
  } catch (error) {
    console.warn("[image] WebP compression failed; uploading original image:", error);
    return { uri: asset.uri, ...fallback, ...(options.includeBase64 && asset.base64 ? { base64: asset.base64 } : {}) };
  }
}
