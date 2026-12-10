import { createHmac } from 'node:crypto';
import type { AppConfigService } from '../../config/app-config.service';
import { HmacBillingProvider } from './hmac-billing-provider';

describe('HmacBillingProvider', () => {
  const secret = 'test-webhook-signing-secret-at-least-32-chars';
  const mockConfig = {
    billing: {
      webhookProvider: 'hmac',
      webhookSecret: secret,
      webhookToleranceSeconds: 300,
    },
  } as unknown as AppConfigService;

  const provider = new HmacBillingProvider(mockConfig);

  it('accepts valid timestamped HMAC-SHA256 webhook signature', () => {
    const payload = JSON.stringify({ eventId: 'evt_1' });
    const ts = Math.floor(Date.now() / 1000);
    const sig = createHmac('sha256', secret).update(`${ts}.${payload}`).digest('hex');

    expect(provider.verifyWebhookSignature(payload, `t=${ts},v1=${sig}`)).toBe(true);
  });

  it('rejects expired timestamp replay attempts', () => {
    const payload = JSON.stringify({ eventId: 'evt_1' });
    const oldTs = Math.floor(Date.now() / 1000) - 600;
    const sig = createHmac('sha256', secret).update(`${oldTs}.${payload}`).digest('hex');

    expect(provider.verifyWebhookSignature(payload, `t=${oldTs},v1=${sig}`)).toBe(false);
  });

  it('rejects forged signatures', () => {
    const payload = JSON.stringify({ eventId: 'evt_1' });
    expect(provider.verifyWebhookSignature(payload, 't=1700000000,v1=deadbeef')).toBe(false);
    expect(provider.verifyWebhookSignature(payload, undefined)).toBe(false);
  });
});
