import { BadRequestException } from '@nestjs/common';

const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

/**
 * Validates product image MIME type, size limit, and binary magic bytes before storage upload.
 */
export function validateAndDecodeProductImage(
  base64Content: string,
  declaredMimeType: string,
): Buffer {
  if (!ALLOWED_MIME_TYPES.has(declaredMimeType)) {
    throw new BadRequestException(
      `Unsupported image MIME type "${declaredMimeType}". Allowed: image/jpeg, image/png, image/webp`,
    );
  }

  const normalized = base64Content.replace(/^data:[^;]+;base64,/, '').trim();
  const buffer = Buffer.from(normalized, 'base64');

  if (buffer.byteLength === 0) {
    throw new BadRequestException('Uploaded image content is empty');
  }
  if (buffer.byteLength > MAX_IMAGE_SIZE_BYTES) {
    throw new BadRequestException('Image exceeds maximum allowed size of 5 MB');
  }

  const isJpeg =
    declaredMimeType === 'image/jpeg' &&
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff;

  const isPng =
    declaredMimeType === 'image/png' &&
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47;

  const isWebp =
    declaredMimeType === 'image/webp' &&
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP';

  if (!isJpeg && !isPng && !isWebp) {
    throw new BadRequestException('Image file signature does not match declared MIME type');
  }

  return buffer;
}
