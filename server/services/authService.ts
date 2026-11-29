import { getStore } from '../db/index.ts';
import type { AuthSessionResult } from '../db/types.ts';
import { AppError, type AuthUserContext } from '../types/domain.ts';
import { logSecurityEvent } from '../utils/monitoring.ts';

interface FailedLoginAttemptTracker {
  failures: number;
  windowStartMs: number;
  lockedUntilMs: number | null;
}

const MAX_FAILED_LOGINS = 5;
const FAILED_WINDOW_MS = 10 * 60 * 1000;
const LOCKOUT_DURATION_MS = 5 * 60 * 1000;

const loginAttemptsByEmail = new Map<string, FailedLoginAttemptTracker>();

export function resetLoginAttemptsForTesting(): void {
  loginAttemptsByEmail.clear();
}

export const authService = {
  async register(input: {
    email: string;
    password: string;
    fullName: string;
    phone?: string;
  }): Promise<AuthSessionResult> {
    return getStore().registerUser(input);
  },

  async login(input: { email: string; password: string }): Promise<AuthSessionResult> {
    const normalizedEmail = input.email.trim().toLowerCase();
    const now = Date.now();
    const existing = loginAttemptsByEmail.get(normalizedEmail);

    if (existing?.lockedUntilMs && existing.lockedUntilMs > now) {
      const retrySeconds = Math.ceil((existing.lockedUntilMs - now) / 1000);
      logSecurityEvent({
        event: 'login_locked_out',
        severity: 'warn',
        details: { retrySeconds },
      });
      throw new AppError(
        429,
        'ACCOUNT_TEMPORARILY_LOCKED',
        `Too many unsuccessful sign-in attempts. Please wait ${retrySeconds} seconds before trying again.`
      );
    }

    try {
      const session = await getStore().loginUser(input);
      loginAttemptsByEmail.delete(normalizedEmail);
      return session;
    } catch (error) {
      const tracker: FailedLoginAttemptTracker =
        existing && now - existing.windowStartMs <= FAILED_WINDOW_MS
          ? existing
          : { failures: 0, windowStartMs: now, lockedUntilMs: null };
      tracker.failures += 1;

      if (tracker.failures >= MAX_FAILED_LOGINS) {
        tracker.lockedUntilMs = now + LOCKOUT_DURATION_MS;
        logSecurityEvent({
          event: 'login_bruteforce_lockout_triggered',
          severity: 'warn',
          details: { failures: tracker.failures },
        });
      }

      loginAttemptsByEmail.set(normalizedEmail, tracker);
      throw error;
    }
  },

  async logout(accessToken: string | null | undefined): Promise<void> {
    if (accessToken) {
      await getStore().logoutUser(accessToken);
    }
  },

  async requestPasswordReset(input: { email: string; redirectTo?: string }): Promise<void> {
    await getStore().requestPasswordReset(input);
  },

  async getProfile(userId: string): Promise<AuthUserContext> {
    const profile = await getStore().getProfileByUserId(userId);
    if (!profile) {
      throw new AppError(404, 'PROFILE_NOT_FOUND', 'User profile not found.');
    }
    return profile;
  },

  async updateProfile(
    userId: string,
    updates: { fullName: string; phone: string | null }
  ): Promise<AuthUserContext> {
    return getStore().updateProfileByUserId(userId, updates);
  },
};
