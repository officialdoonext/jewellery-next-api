import { Injectable, type NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { AppConfigService } from '../../config/app-config.service';

const HTTP_STATUS_UPGRADE_REQUIRED = 426;

/**
 * Rejects non-HTTPS API traffic when ENFORCE_HTTPS=true (typically behind a TLS reverse proxy).
 */
@Injectable()
export class HttpsEnforcementMiddleware implements NestMiddleware {
  constructor(private readonly config: AppConfigService) {}

  use(req: Request, res: Response, next: NextFunction): void {
    if (!this.config.enforceHttps) {
      next();
      return;
    }

    const forwardedProto = req.headers['x-forwarded-proto'];
    const isSecure =
      req.secure ||
      (typeof forwardedProto === 'string' &&
        forwardedProto.split(',')[0]?.trim().toLowerCase() === 'https');

    if (!isSecure) {
      res.status(HTTP_STATUS_UPGRADE_REQUIRED).json({
        success: false,
        message: 'HTTPS is required for all API requests',
        error: { code: 'HTTPS_REQUIRED' },
        meta: { timestamp: new Date().toISOString() },
      });
      return;
    }

    next();
  }
}
