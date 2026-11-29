import type { CookieOptions, Request, Response } from 'express';
import { extractAccessToken, SESSION_COOKIE_NAME } from '../middleware/auth.ts';
import { authService } from '../services/authService.ts';
import { AppError, sendSuccess } from '../types/domain.ts';
import { logSecurityEvent } from '../utils/monitoring.ts';
import {
  loginSchema,
  profileUpdateSchema,
  registerSchema,
  resetPasswordSchema,
} from '../validation/schemas.ts';

function buildSessionCookieOptions(req: Request, maxAgeMs?: number): CookieOptions {
  const isHttps =
    req.secure ||
    String(req.headers['x-forwarded-proto'] || '')
      .toLowerCase()
      .includes('https');

  return {
    httpOnly: true,
    path: '/',
    sameSite: isHttps ? 'none' : 'lax',
    secure: isHttps,
    ...(typeof maxAgeMs === 'number' ? { maxAge: maxAgeMs } : {}),
  };
}

export const authController = {
  async register(req: Request, res: Response): Promise<void> {
    const parsed = registerSchema.parse(req.body);
    const session = await authService.register(parsed);
    res.cookie(
      SESSION_COOKIE_NAME,
      session.accessToken,
      buildSessionCookieOptions(req, session.expiresInSeconds * 1000)
    );
    logSecurityEvent({
      event: 'auth_register_succeeded',
      severity: 'info',
      ip: req.ip,
      userId: session.user.id,
    });
    sendSuccess(res, session, 201);
  },

  async login(req: Request, res: Response): Promise<void> {
    const parsed = loginSchema.parse(req.body);
    const session = await authService.login(parsed);
    res.cookie(
      SESSION_COOKIE_NAME,
      session.accessToken,
      buildSessionCookieOptions(req, session.expiresInSeconds * 1000)
    );
    logSecurityEvent({
      event: 'auth_login_succeeded',
      severity: 'info',
      ip: req.ip,
      userId: session.user.id,
    });
    sendSuccess(res, session, 200);
  },

  async logout(req: Request, res: Response): Promise<void> {
    const token = extractAccessToken(req);
    await authService.logout(token);
    res.clearCookie(SESSION_COOKIE_NAME, buildSessionCookieOptions(req));
    sendSuccess(res, { loggedOut: true }, 200);
  },

  async getSession(req: Request, res: Response): Promise<void> {
    sendSuccess(
      res,
      {
        authenticated: Boolean(req.authUser),
        user: req.authUser ?? null,
      },
      200
    );
  },

  async resetPassword(req: Request, res: Response): Promise<void> {
    const parsed = resetPasswordSchema.parse(req.body);
    await authService.requestPasswordReset(parsed);
    sendSuccess(
      res,
      {
        message:
          'If an account matches this email address, password reset instructions have been issued.',
      },
      200
    );
  },

  async getProfile(req: Request, res: Response): Promise<void> {
    if (!req.authUser) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
    }
    const profile = await authService.getProfile(req.authUser.id);
    sendSuccess(res, profile, 200);
  },

  async updateProfile(req: Request, res: Response): Promise<void> {
    if (!req.authUser) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
    }
    const parsed = profileUpdateSchema.parse(req.body);
    const updated = await authService.updateProfile(req.authUser.id, {
      fullName: parsed.fullName,
      phone: parsed.phone ?? null,
    });
    sendSuccess(res, updated, 200);
  },
};
