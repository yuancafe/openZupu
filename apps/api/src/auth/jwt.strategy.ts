import { ExtractJwt, Strategy } from 'passport-jwt';
import { PassportStrategy } from '@nestjs/passport';
import { Injectable, UnauthorizedException } from '@nestjs/common';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor() {
    const jwtSecret = process.env.JWT_SECRET;
    if (!jwtSecret && process.env.NODE_ENV !== 'test') {
      throw new Error(
        'FATAL: JWT_SECRET environment variable is required but not set!',
      );
    }
    super({
      jwtFromRequest: ExtractJwt.fromExtractors([
        ExtractJwt.fromAuthHeaderAsBearerToken(),
        (req: { cookies?: Record<string, unknown> }) => {
          const token = req?.cookies?.token;
          return typeof token === 'string' ? token : null;
        },
      ]),
      ignoreExpiration: false,
      secretOrKey: jwtSecret || 'dev-secret-change-me',
    });
  }

  validate(payload: {
    sub?: string;
    username?: string;
    role?: string;
    tokenUse?: string;
  }) {
    if (
      !payload.sub ||
      !payload.username ||
      payload.tokenUse === 'refresh' ||
      (payload.role !== 'USER' && payload.role !== 'ADMIN')
    ) {
      return Promise.reject(
        new UnauthorizedException('Expected an access token'),
      );
    }
    return Promise.resolve({
      userId: payload.sub,
      username: payload.username,
      role: payload.role,
    });
  }
}
