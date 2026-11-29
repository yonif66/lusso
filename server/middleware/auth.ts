import type { NextFunction, Request, Response } from 'express';
import { getStore } from '../db/index.ts';
import { AppError, type AuthUserContext, type RoleCode } from '../types/domain.ts';
import { parseCookieHeader } from './security.ts';

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthUserContext | null;
      accessToken?: string | null;
    }
  }
}

export const SESSION_COOKIE_NAME = 'lusso_session';

export function extractAccessToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (header) {
    const [scheme, token] = header.split(' ');
    if (scheme && scheme.toLowerCase() === 'bearer' && token) {
      return token.trim();
    }
  }

  const cookies = parseCookieHeader(req.headers.cookie);
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  return cookieToken && cookieToken.trim().length > 0 ? cookieToken.trim() : null;
}

export async function optionalAuth(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const token = extractAccessToken(req);
    if (!token) {
      req.authUser = null;
      req.accessToken = null;
      next();
      return;
    }
    const user = await getStore().verifyAccessToken(token);
    req.authUser = user;
    req.accessToken = user ? token : null;
    next();
  } catch (err) {
    next(err);
  }
}

export async function requireAuth(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const token = extractAccessToken(req);
    if (!token) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication session or bearer token is required.');
    }
    const user = await getStore().verifyAccessToken(token);
    if (!user) {
      throw new AppError(401, 'INVALID_TOKEN', 'Session token is invalid or expired.');
    }
    req.authUser = user;
    req.accessToken = token;
    next();
  } catch (err) {
    next(err);
  }
}

export function requireRole(...allowedRoles: RoleCode[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const user = req.authUser;
    if (!user) {
      next(new AppError(401, 'UNAUTHORIZED', 'Authentication is required.'));
      return;
    }

    const hasMatch = user.roles.some((role) => allowedRoles.includes(role));
    if (!hasMatch) {
      next(
        new AppError(
          403,
          'FORBIDDEN',
          'You do not have permission to perform this action.'
        )
      );
      return;
    }

    next();
  };
}
