import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';

type Account = { id: string; username: string; role: string };
const refreshLifetime = 7 * 24 * 60 * 60 * 1000;

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
  ) {}

  private issueTokens({ id, username, role }: Account) {
    return {
      access_token: this.jwtService.sign(
        { sub: id, username, role },
        { expiresIn: '15m' },
      ),
      // Concurrent logins by the same user must not produce identical JWTs.
      refresh_token: this.jwtService.sign(
        { sub: id, tokenUse: 'refresh' },
        { expiresIn: '7d', jwtid: randomUUID() },
      ),
      user: { id, username, role },
    };
  }

  async login(user: Account) {
    void this.cleanExpiredTokens();
    const tokens = this.issueTokens(user);
    await this.prisma.refreshToken.create({
      data: {
        token: tokens.refresh_token,
        userId: user.id,
        expiresAt: new Date(Date.now() + refreshLifetime),
      },
    });
    return tokens;
  }

  async refresh(refreshToken: string) {
    const invalid = new UnauthorizedException(
      'Invalid or expired refresh token',
    );
    let decoded: { sub: string; tokenUse?: string; role?: string };
    try {
      decoded = this.jwtService.verify(refreshToken);
    } catch {
      throw invalid;
    }
    // Pre-upgrade refresh tokens have only a subject. They must also be
    // present in the session table and are replaced on first use.
    if (
      !decoded.sub ||
      decoded.role ||
      (decoded.tokenUse !== undefined && decoded.tokenUse !== 'refresh')
    )
      throw invalid;

    const session = await this.prisma.refreshToken.findUnique({
      where: { token: refreshToken },
      include: { user: { select: { id: true, username: true, role: true } } },
    });
    if (!session || session.userId !== decoded.sub) throw invalid;
    if (session.expiresAt <= new Date()) {
      await this.prisma.refreshToken.deleteMany({
        where: { token: refreshToken },
      });
      throw invalid;
    }

    const tokens = this.issueTokens(session.user);
    // Atomic compare-and-set: only one refresh may consume this exact token.
    const updated = await this.prisma.refreshToken.updateMany({
      where: {
        id: session.id,
        token: refreshToken,
        expiresAt: { gt: new Date() },
      },
      data: {
        token: tokens.refresh_token,
        expiresAt: new Date(Date.now() + refreshLifetime),
      },
    });
    if (updated.count !== 1) throw invalid;
    return tokens;
  }

  async logout(refreshToken: string) {
    await this.prisma.refreshToken.deleteMany({
      where: { token: refreshToken },
    });
  }

  private async cleanExpiredTokens() {
    await this.prisma.refreshToken
      .deleteMany({
        where: { expiresAt: { lt: new Date() } },
      })
      .catch(() => {});
  }
}
