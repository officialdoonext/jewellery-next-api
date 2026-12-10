import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { createClient } from '@supabase/supabase-js';
import { AppConfigService } from '../config/app-config.service';
import type { StoragePort, StoredObjectResult, UploadObjectInput } from './storage.port';

@Injectable()
export class SupabaseStorageAdapter implements StoragePort {
  private readonly client: ReturnType<typeof createClient>;
  private readonly bucket: string;

  constructor(private readonly config: AppConfigService) {
    this.client = createClient(this.config.supabase.url, this.config.supabase.serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    this.bucket = this.config.supabase.storageBucket;
  }

  async uploadObject(input: UploadObjectInput): Promise<StoredObjectResult> {
    const sanitizedName = input.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const sanitizedFolder = input.folder.replace(/[^a-zA-Z0-9/_-]/g, '');
    const key = `tenants/${input.tenantId}/${sanitizedFolder}/${randomUUID()}-${sanitizedName}`;

    const { error } = await this.client.storage.from(this.bucket).upload(key, input.buffer, {
      contentType: input.contentType,
      upsert: false,
    });

    if (error) {
      throw new Error(`Storage upload failed: ${error.message}`);
    }

    return {
      key,
      bucket: this.bucket,
      contentType: input.contentType,
      sizeBytes: input.buffer.byteLength,
    };
  }

  async createSignedReadUrl(key: string, expiresInSeconds: number): Promise<string> {
    const { data, error } = await this.client.storage
      .from(this.bucket)
      .createSignedUrl(key, expiresInSeconds);

    if (error || !data?.signedUrl) {
      throw new Error(`Failed to generate signed URL: ${error?.message ?? 'Unknown error'}`);
    }

    return data.signedUrl;
  }

  async deleteObject(key: string): Promise<void> {
    const { error } = await this.client.storage.from(this.bucket).remove([key]);
    if (error) {
      throw new Error(`Storage delete failed: ${error.message}`);
    }
  }
}
