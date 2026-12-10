import type { z } from 'zod';

export interface ZodDtoClass<TSchema extends z.ZodType> {
  new (): z.infer<TSchema>;
  readonly schema: TSchema;
  readonly isZodDto: true;
}

/**
 * Creates a NestJS-compatible DTO class backed by a Zod schema.
 * Enables single-source runtime validation in ZodValidationPipe and static TypeScript typing.
 */
export function createZodDto<TSchema extends z.ZodType>(schema: TSchema): ZodDtoClass<TSchema> {
  class AugmentedZodDto {
    static readonly schema = schema;
    static readonly isZodDto = true as const;
  }

  return AugmentedZodDto as unknown as ZodDtoClass<TSchema>;
}

export function isZodDtoClass(metatype: unknown): metatype is ZodDtoClass<z.ZodType> {
  return (
    typeof metatype === 'function' &&
    'isZodDto' in metatype &&
    (metatype as { isZodDto?: unknown }).isZodDto === true &&
    'schema' in metatype
  );
}
