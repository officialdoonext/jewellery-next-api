import { BadRequestException } from '@nestjs/common';

const MAX_DOCUMENT_SIZE_BYTES = 5 * 1024 * 1024;
const ALLOWED_DOCUMENT_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);

/**
 * Validates customer document MIME type, byte size, and binary magic header.
 */
export function validateAndDecodeCustomerDocument(
  base64Content: string,
  declaredMimeType: string,
): Buffer {
  if (!ALLOWED_DOCUMENT_MIMES.has(declaredMimeType)) {
    throw new BadRequestException(
      `Unsupported document MIME type "${declaredMimeType}". Allowed: image/jpeg, image/png, image/webp, application/pdf`,
    );
  }

  const normalized = base64Content.replace(/^data:[^;]+;base64,/, '').trim();
  const buffer = Buffer.from(normalized, 'base64');

  if (buffer.byteLength === 0) {
    throw new BadRequestException('Uploaded document content is empty');
  }
  if (buffer.byteLength > MAX_DOCUMENT_SIZE_BYTES) {
    throw new BadRequestException('Document exceeds maximum allowed size of 5 MB');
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

  const isPdf =
    declaredMimeType === 'application/pdf' &&
    buffer.length >= 4 &&
    buffer.subarray(0, 4).toString('ascii') === '%PDF';

  if (!isJpeg && !isPng && !isWebp && !isPdf) {
    throw new BadRequestException('Document file signature does not match declared MIME type');
  }

  return buffer;
}

/**
 * Masks sensitive identity numbers so only the last 4 characters are retained.
 */
export function maskKycReference(rawReference?: string | null): string | null {
  if (!rawReference) {
    return null;
  }
  const clean = rawReference.trim();
  if (clean.length <= 4) {
    return '****';
  }
  return `${'*'.repeat(Math.min(clean.length - 4, 8))}${clean.slice(-4)}`;
}
