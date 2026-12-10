import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator';
import { AuthRepository } from '../auth.repository';
import type { AuthenticatedRequest } from '../auth.types';
import { JwtVerifierService } from '../jwt-verifier.service';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwtVerifier: JwtVerifierService,
    private readonly authRepository: AuthRepository,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') {
      return true;
    }

    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const authHeader = request.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('Missing or invalid Authorization Bearer token');
    }

    const rawToken = authHeader.slice('Bearer '.length).trim();
    if (!rawToken) {
      throw new UnauthorizedException('Bearer token cannot be empty');
    }

    const claims = await this.jwtVerifier.verifyAccessToken(rawToken);
    const localUser = await this.authRepository.findUserByAuthProviderId(claims.authProviderId);

    if (!localUser) {
      throw new UnauthorizedException('Authenticated user profile is not provisioned');
    }

    if (localUser.status !== 'ACTIVE') {
      throw new ForbiddenException('User account is suspended or inactive');
    }

    if (claims.sessionId) {
      const sessionActive = await this.authRepository.isSessionActive(
        localUser.id,
        claims.sessionId,
      );
      if (!sessionActive) {
        throw new UnauthorizedException('Session has been revoked or expired');
      }
    }

    request.user = {
      userId: localUser.id,
      authProviderId: localUser.authProviderId,
      email: localUser.email,
      fullName: localUser.fullName,
      mobileNumber: localUser.mobileNumber,
      status: localUser.status,
      isPlatformAdmin: localUser.isPlatformAdmin,
      mfaEnabled: localUser.mfaEnabled,
      sessionId: claims.sessionId,
      aal: claims.aal,
      rawToken,
    };

    return true;
  }
}
