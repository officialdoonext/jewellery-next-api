import { z } from 'zod';

export interface ZodDtoClass<TSchema extends z.ZodType> {
  new (): z.infer<TSchema>;
  readonly schema: TSchema;
  readonly isZodDto: true;
  _OPENAPI_METADATA_FACTORY?: () => Record<string, Record<string, unknown>>;
}

function mapJsonSchemaProperty(
  prop: Record<string, unknown>,
  required: boolean,
): Record<string, unknown> {
  const result: Record<string, unknown> = { required };

  const jsonType = prop.type;
  if (jsonType === 'string') {
    result.type = String;
  } else if (jsonType === 'number' || jsonType === 'integer') {
    result.type = Number;
  } else if (jsonType === 'boolean') {
    result.type = Boolean;
  } else if (jsonType === 'array') {
    result.type = Array;
    if (prop.items && typeof prop.items === 'object') {
      const itemType = (prop.items as Record<string, unknown>).type;
      if (itemType === 'string') {
        result.items = { type: 'string' };
      } else if (itemType === 'number' || itemType === 'integer') {
        result.items = { type: 'number' };
      }
    }
  } else if (jsonType === 'object') {
    result.type = Object;
  } else {
    result.type = 'string';
  }

  for (const key of [
    'enum',
    'format',
    'minLength',
    'maxLength',
    'minimum',
    'maximum',
    'default',
    'description',
  ]) {
    if (prop[key] !== undefined) {
      result[key] = prop[key];
    }
  }

  return result;
}

/**
 * Creates a NestJS-compatible DTO class backed by a Zod schema.
 * Enables single-source runtime validation in ZodValidationPipe, static TypeScript typing,
 * and automatic Swagger OpenAPI property metadata generation via _OPENAPI_METADATA_FACTORY.
 */
export function createZodDto<TSchema extends z.ZodType>(schema: TSchema): ZodDtoClass<TSchema> {
  class AugmentedZodDto {
    static readonly schema = schema;
    static readonly isZodDto = true as const;

    static _OPENAPI_METADATA_FACTORY(): Record<string, Record<string, unknown>> {
      try {
        const jsonSchema = z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }) as {
          properties?: Record<string, Record<string, unknown>>;
          required?: string[];
        };

        const props = jsonSchema.properties ?? {};
        const requiredSet = new Set(jsonSchema.required ?? []);
        const metadata: Record<string, Record<string, unknown>> = {};

        for (const [key, propSchema] of Object.entries(props)) {
          metadata[key] = mapJsonSchemaProperty(propSchema, requiredSet.has(key));
        }

        return metadata;
      } catch {
        return {};
      }
    }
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
