import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';
import { createZodDto } from '../dto/zod-dto';
import { ZodValidationPipe } from './zod-validation.pipe';

const sampleSchema = z.object({
  barcode: z.string().trim().min(3),
  weightGrams: z.coerce.number().positive(),
});

class SampleDto extends createZodDto(sampleSchema) {}

describe('ZodValidationPipe', () => {
  const pipe = new ZodValidationPipe();

  it('validates and transforms valid DTO payloads', () => {
    const result = pipe.transform(
      { barcode: '  GNX-1001  ', weightGrams: '10.5' },
      { type: 'body', metatype: SampleDto },
    );

    expect(result).toEqual({ barcode: 'GNX-1001', weightGrams: 10.5 });
  });

  it('throws BadRequestException with structured field details on invalid input', () => {
    expect.assertions(2);
    try {
      pipe.transform({ barcode: 'A', weightGrams: -5 }, { type: 'body', metatype: SampleDto });
    } catch (error) {
      expect(error).toBeInstanceOf(BadRequestException);
      const response = (error as BadRequestException).getResponse() as {
        code: string;
        details: Array<{ field: string }>;
      };
      expect(response.code).toBe('VALIDATION_ERROR');
    }
  });
});
