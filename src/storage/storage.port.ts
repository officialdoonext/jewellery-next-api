export interface UploadObjectInput {
  tenantId: string;
  folder: string;
  fileName: string;
  contentType: string;
  buffer: Buffer;
}

export interface StoredObjectResult {
  key: string;
  bucket: string;
  contentType: string;
  sizeBytes: number;
}

export const STORAGE_PORT = Symbol('STORAGE_PORT');

/**
 * Storage provider abstraction allowing Supabase Storage initially and S3-compatible providers later
 * without changing domain module code.
 */
export interface StoragePort {
  uploadObject(input: UploadObjectInput): Promise<StoredObjectResult>;
  createSignedReadUrl(key: string, expiresInSeconds: number): Promise<string>;
  deleteObject(key: string): Promise<void>;
}
