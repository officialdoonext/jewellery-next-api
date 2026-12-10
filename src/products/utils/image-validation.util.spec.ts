import { BadRequestException } from '@nestjs/common';
import { validateAndDecodeProductImage } from './image-validation.util';

describe('validateAndDecodeProductImage', () => {
  it('accepts valid PNG magic bytes', () => {
    const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01]);
    const decoded = validateAndDecodeProductImage(pngHeader.toString('base64'), 'image/png');
    expect(decoded.byteLength).toBe(10);
  });

  it('rejects files whose binary magic bytes do not match declared MIME type', () => {
    const fakePng = Buffer.from('<html><script>alert(1)</script></html>', 'utf8');
    expect(() => validateAndDecodeProductImage(fakePng.toString('base64'), 'image/png')).toThrow(
      BadRequestException,
    );
  });

  it('rejects unsupported MIME types', () => {
    expect(() => validateAndDecodeProductImage('YWJj', 'image/svg+xml')).toThrow(
      BadRequestException,
    );
  });
});
