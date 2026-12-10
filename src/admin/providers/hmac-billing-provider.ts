import { createHmac, timingSafeEqual } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { AppConfigService } from '../../config/app-config.service';
import type { BillingProviderPort } from './billing-provider.port';

/**
 * Verifies HMAC-SHA256 webhook signatures with optional replay timestamp window (`t=<epoch>,v1=<hex>`).
 * Fails closed when PAYMENT_WEBHOOK_SECRET is not configured.
 */
@Injectable()
export class HmacBillingProvider implements BillingProviderPort {
  constructor(private readonly config: AppConfigService) {}

  verifyWebhookSignature(rawPayload: string, signatureHeader: string | undefined): boolean {
    const secret = this.config.billing.webhookSecret;
    if (!secret || !signatureHeader) {
      return false;
    }

    const parsed = this.parseHeader(signatureHeader);
    if (!parsed.v1) {
      return false;
    }

    let signedContent = rawPayload;
    if (parsed.t !== undefined) {
      const nowSec = Math.floor(Date.now() / 1000);
      if (Math.abs(nowSec - parsed.t) > this.config.billing.webhookToleranceSeconds) {
        return false;
      }
      signedContent = `${parsed.t}.${rawPayload}`;
    }

    const expectedHex = createHmac('sha256', secret).update(signedContent).digest('hex');
    const actualBuf = Buffer.from(parsed.v1, 'hex');
    const expectedBuf = Buffer.from(expectedHex, 'hex');

    if (actualBuf.length === 0 || actualBuf.length !== expectedBuf.length) {
      return false;
    }

    return timingSafeEqual(actualBuf, expectedBuf);
  }

  private parseHeader(header: string): { t?: number; v1?: string } {
    if (!header.includes('=')) {
      return { v1: header.trim() };
    }

    const parts = header.split(',').map((p) => p.trim());
    let t: number | undefined;
    let v1: string | undefined;

    for (const part of parts) {
      const [k, v] = part.split('=');
      if (k === 't' && v) {
        const num = Number(v);
        if (Number.isFinite(num)) {
          t = num;
        }
      } else if (k === 'v1' && v) {
        v1 = v;
      }
    }

    return { t, v1 };
  }
}
