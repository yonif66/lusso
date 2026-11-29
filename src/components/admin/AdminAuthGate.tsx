import React, { useState } from 'react';
import { ArrowLeft, ShieldAlert } from 'lucide-react';
import { useAuth } from '../../state/AuthContext';
import { AppLink } from '../ui/AppLink';

export function AdminAuthGate({ children }: { children: React.ReactNode }) {
  const { user, isAuthenticated, isInitializing, login, logout } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (isInitializing) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-ivory px-6 text-sm text-espresso-soft">
        Verifying Lusso Pastry staff session...
      </div>
    );
  }

  const isStaff = Boolean(user?.roles.some((r) => r !== 'customer'));

  if (!isAuthenticated || !user) {
    const handleSubmit = async (e: React.FormEvent) => {
      e.preventDefault();
      setError(null);
      setSubmitting(true);
      try {
        await login(email.trim(), password);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to sign in.');
      } finally {
        setSubmitting(false);
      }
    };

    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-ivory px-6 py-12">
        <div className="w-full max-w-md border border-espresso/15 bg-white p-8 sm:p-10">
          <p className="text-xs font-medium uppercase tracking-[0.22em] text-gold-muted">
            Lusso Pastry · Addis Ababa
          </p>
          <h1 className="mt-2 font-display text-3xl font-normal uppercase tracking-[0.06em] text-espresso">
            Staff &amp; Admin Portal
          </h1>
          <p className="mt-2 text-sm text-espresso-soft">
            Sign in with an authorized staff account to access operations, kitchen preparation, inventory, or store administration.
          </p>

          {error && (
            <div
              role="alert"
              className="mt-5 border border-crimson/35 bg-crimson/5 p-3 text-xs text-crimson"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-5">
            <div>
              <label
                htmlFor="admin-login-email"
                className="block text-xs font-medium uppercase tracking-[0.14em] text-espresso"
              >
                Staff Email
              </label>
              <input
                id="admin-login-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="staff@lussopastry.et"
                className="mt-2 min-h-[44px] w-full border border-espresso/20 bg-ivory/40 px-3.5 py-2.5 text-sm text-espresso focus:border-espresso focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="admin-login-password"
                className="block text-xs font-medium uppercase tracking-[0.14em] text-espresso"
              >
                Password
              </label>
              <input
                id="admin-login-password"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                className="mt-2 min-h-[44px] w-full border border-espresso/20 bg-ivory/40 px-3.5 py-2.5 text-sm text-espresso focus:border-espresso focus:bg-white focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="min-h-[46px] w-full bg-espresso px-6 py-3 text-xs font-medium uppercase tracking-[0.18em] text-ivory transition-colors hover:bg-crimson disabled:opacity-60"
            >
              {submitting ? 'Signing In...' : 'Enter Staff Portal'}
            </button>
          </form>

          <div className="mt-6 border-t border-espresso/10 pt-5 text-center">
            <AppLink
              to="/"
              className="inline-flex items-center gap-1.5 text-xs uppercase tracking-[0.14em] text-espresso-soft transition-colors hover:text-espresso"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Return to Storefront</span>
            </AppLink>
          </div>
        </div>
      </div>
    );
  }

  if (!isStaff) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-ivory px-6 py-12">
        <div className="w-full max-w-md border border-crimson/25 bg-white p-8 text-center">
          <ShieldAlert className="mx-auto h-9 w-9 text-crimson" aria-hidden="true" />
          <h1 className="mt-4 font-display text-2xl uppercase tracking-[0.06em] text-espresso">
            Staff Authorization Required
          </h1>
          <p className="mt-2 text-sm text-espresso-soft">
            You are currently signed in as <span className="font-medium text-espresso">{user.email}</span> with a customer profile. Customer accounts cannot access internal café administration.
          </p>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
            <AppLink
              to="/"
              className="inline-flex min-h-[42px] items-center justify-center bg-espresso px-5 py-2 text-xs uppercase tracking-[0.16em] text-ivory hover:bg-crimson"
            >
              Customer Storefront
            </AppLink>
            <button
              type="button"
              onClick={() => void logout()}
              className="min-h-[42px] border border-espresso/25 px-5 py-2 text-xs uppercase tracking-[0.16em] text-espresso hover:border-crimson hover:text-crimson"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
