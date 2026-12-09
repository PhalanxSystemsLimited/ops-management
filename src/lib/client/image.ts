/**
 * Client-side image compression for profile photos.
 *
 * Large phone photos (often 3–12 MB, 4000px+) are turned into a small square
 * avatar on a <canvas> before upload:
 *  - EXIF orientation is respected (photos from phones are not sideways),
 *  - the image is centre-cropped to a square,
 *  - it is scaled down in halving steps (a single big jump looks soft/aliased),
 *    then a final high-quality pass to the target size,
 *  - it is encoded as WebP (JPEG fallback) at high quality.
 * A 256px avatar comes out around 10–30 KB and stays sharp at every size the
 * app shows (up to 64px, i.e. 192px on 3x screens).
 */

export const AVATAR_SIZE = 256;
export const MAX_INPUT_BYTES = 20 * 1024 * 1024;
const ACCEPTED = /^image\/(jpeg|png|webp|gif|bmp|avif|heic|heif)$/i;

export interface CompressedImage {
  blob: Blob;
  type: 'image/webp' | 'image/jpeg';
  width: number;
  height: number;
  originalBytes: number;
}

async function decode(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if ('createImageBitmap' in window) {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch {
      // fall through to <img> decoding (older Safari, some formats)
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function canvas(width: number, height: number) {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('Your browser cannot process images');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  return { c, ctx };
}

function toBlob(c: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => c.toBlob(resolve, type, quality));
}

/** Compress an image file into a square avatar. Throws a user-readable Error. */
export async function compressAvatar(file: File, size = AVATAR_SIZE): Promise<CompressedImage> {
  if (!ACCEPTED.test(file.type)) throw new Error('Choose a JPG, PNG or WebP image');
  if (file.size > MAX_INPUT_BYTES) throw new Error('That image is larger than 20 MB');

  let source: ImageBitmap | HTMLImageElement;
  try {
    source = await decode(file);
  } catch {
    throw new Error('That image could not be read. Try a JPG or PNG.');
  }
  const srcW = 'naturalWidth' in source ? source.naturalWidth : source.width;
  const srcH = 'naturalHeight' in source ? source.naturalHeight : source.height;
  if (!srcW || !srcH) throw new Error('That image is empty');

  // Centre crop to a square.
  const side = Math.min(srcW, srcH);
  const sx = Math.round((srcW - side) / 2);
  const sy = Math.round((srcH - side) / 2);
  const target = Math.min(size, side);

  // Step down by halves while the image is more than twice the target.
  let current = side;
  let { c, ctx } = canvas(side, side);
  ctx.drawImage(source, sx, sy, side, side, 0, 0, side, side);
  if ('close' in source) source.close();
  while (current / 2 >= target * 2) {
    const next = Math.round(current / 2);
    const step = canvas(next, next);
    step.ctx.drawImage(c, 0, 0, current, current, 0, 0, next, next);
    c = step.c;
    ctx = step.ctx;
    current = next;
  }
  const out = canvas(target, target);
  out.ctx.drawImage(c, 0, 0, current, current, 0, 0, target, target);

  // WebP where supported (smaller at the same clarity), otherwise JPEG.
  let blob = await toBlob(out.c, 'image/webp', 0.86);
  let type: CompressedImage['type'] = 'image/webp';
  if (!blob || blob.type !== 'image/webp') {
    // JPEG has no transparency: paint a white background first.
    const flat = canvas(target, target);
    flat.ctx.fillStyle = '#ffffff';
    flat.ctx.fillRect(0, 0, target, target);
    flat.ctx.drawImage(out.c, 0, 0);
    blob = await toBlob(flat.c, 'image/jpeg', 0.88);
    type = 'image/jpeg';
  }
  if (!blob) throw new Error('Could not compress the image');
  return { blob, type, width: target, height: target, originalBytes: file.size };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
