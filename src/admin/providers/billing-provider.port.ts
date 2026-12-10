export const BILLING_PROVIDER_PORT = Symbol('BILLING_PROVIDER_PORT');

export interface BillingProviderPort {
  verifyWebhookSignature(rawPayload: string, signatureHeader: string | undefined): boolean;
}
