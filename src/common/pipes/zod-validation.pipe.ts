import {
  type ArgumentMetadata,
  BadRequestException,
  Injectable,
  type PipeTransform,
} from '@nestjs/common';
import type { z } from 'zod';
import { isZodDtoClass } from '../dto/zod-dto';

export interface ValidationIssue {
  field: string;
  message: string;
  code: string;
}

/**
 * Global NestJS validation pipe powered exclusively by Zod schemas.
 * Rejects invalid payloads with a uniform structured field-level error payload.
 */
@Injectable()
export class ZodValidationPipe implements PipeTransform {
  transform(value: unknown, metadata: ArgumentMetadata): unknown {
    const metatype = metadata.metatype;
    if (!metatype || !isZodDtoClass(metatype)) {
      return value;
    }

    return this.parseWithSchema(metatype.schema, value);
  }

  private parseWithSchema(schema: z.ZodType, value: unknown): unknown {
    const result = schema.safeParse(value);
    if (!result.success) {
      const details: ValidationIssue[] = result.error.issues.map((issue) => ({
        field: issue.path.join('.') || 'body',
        message: issue.message,
        code: issue.code,
      }));

      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Request validation failed',
        details,
      });
    }

    return result.data;
  }
}
