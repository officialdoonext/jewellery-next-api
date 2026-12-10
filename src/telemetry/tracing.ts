import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { NodeSDK } from '@opentelemetry/sdk-node';

let sdk: NodeSDK | null = null;

/**
 * Initializes OpenTelemetry SDK when OTEL_ENABLED=true.
 * Must be invoked prior to importing NestJS / HTTP modules so auto-instrumentations patch cleanly.
 */
export function initTelemetry(): void {
  if (process.env.OTEL_ENABLED !== 'true' || sdk !== null) {
    return;
  }

  const serviceName = process.env.OTEL_SERVICE_NAME ?? 'gamanext-jewellery-erp-api';
  const url = process.env.OTEL_EXPORTER_OTLP_ENDPOINT ?? 'http://localhost:4318/v1/traces';

  process.env.OTEL_SERVICE_NAME = serviceName;

  sdk = new NodeSDK({
    traceExporter: new OTLPTraceExporter({ url }),
    instrumentations: [
      getNodeAutoInstrumentations({
        '@opentelemetry/instrumentation-fs': { enabled: false },
      }),
    ],
  });

  sdk.start();
}

/**
 * Gracefully flushes pending spans during process shutdown.
 */
export async function shutdownTelemetry(): Promise<void> {
  if (sdk) {
    await sdk.shutdown();
    sdk = null;
  }
}
