import React, { useEffect, useState } from 'react';
import { OrderStatusLabel, PaymentStatusLabel } from '../components/admin/AdminShared';
import { AppLink } from '../components/ui/AppLink';
import { SectionHeading } from '../components/ui/SectionHeading';
import { AccountOrdersSkeleton } from '../components/ui/Skeletons';
import { formatAddisDateTime, formatEtb } from '../lib/formatters';
import { orderService } from '../services/patisserieRepository';
import { useAuth } from '../state/AuthContext';
import type { OrderRecord } from '../types/patisserie';

type AuthMode = 'login' | 'register' | 'reset';

export function AccountPage() {
  const {
    user,
    isAuthenticated,
    isInitializing,
    login,
    register,
    logout,
    requestPasswordReset,
    updateProfile,
  } = useAuth();

  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [profileName, setProfileName] = useState('');
  const [profilePhone, setProfilePhone] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [myOrders, setMyOrders] = useState<OrderRecord[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);

  useEffect(() => {
    if (user) {
      setProfileName(user.fullName);
      setProfilePhone(user.phone || '');
    }
  }, [user]);

  useEffect(() => {
    if (!isAuthenticated) {
      setMyOrders([]);
      return;
    }
    setLoadingOrders(true);
    orderService
      .listMyOrders()
      .then((orders) => setMyOrders(orders))
      .catch(() => setMyOrders([]))
      .finally(() => setLoadingOrders(false));
  }, [isAuthenticated]);

  const handleAuthSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setNotice(null);
    setSubmitting(true);

    try {
      if (mode === 'login') {
        await login(email, password);
      } else if (mode === 'register') {
        await register({
          email,
          password,
          fullName,
          phone: phone.trim() || undefined,
        });
      } else {
        const message = await requestPasswordReset(email);
        setNotice(message);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process authentication request.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleProfileSave = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setNotice(null);
    setSavingProfile(true);
    try {
      await updateProfile({
        fullName: profileName.trim(),
        phone: profilePhone.trim() || null,
      });
      setNotice('Your profile details have been updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleLogout = async () => {
    setError(null);
    setNotice(null);
    await logout();
  };

  if (isInitializing) {
    return (
      <div className="py-20 text-center text-sm font-extralight text-espresso-soft">
        Verifying your Lusso Pastry session...
      </div>
    );
  }

  if (isAuthenticated && user) {
    const isStaffMember = user.roles.some((r) => r !== 'customer');

    return (
      <div className="py-14 lg:py-20">
        <div className="mx-auto max-w-5xl px-6 lg:px-10">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-espresso/12 pb-6">
            <SectionHeading
              kicker="Guest & Member Profile"
              title={user.fullName || 'Lusso Pastry Account'}
              subtitle={user.email}
            />
            <div className="flex flex-wrap items-center gap-3">
              {isStaffMember && (
                <AppLink
                  to="/admin"
                  className="lusso-tap inline-flex min-h-[44px] items-center bg-espresso px-6 py-2.5 text-xs font-light uppercase tracking-[0.16em] text-ivory transition-colors hover:bg-crimson"
                >
                  Open Admin Dashboard
                </AppLink>
              )}
              <button
                type="button"
                onClick={handleLogout}
                className="lusso-tap min-h-[44px] border border-espresso/25 px-6 py-2.5 text-xs font-light uppercase tracking-[0.16em] text-espresso transition-colors hover:border-crimson hover:text-crimson"
              >
                Sign Out
              </button>
            </div>
          </div>

          {error && (
            <div role="alert" className="mt-6 border border-crimson/35 bg-white p-4 text-sm font-light text-crimson">
              {error}
            </div>
          )}
          {notice && (
            <div role="status" className="mt-6 border border-gold/50 bg-white p-4 text-sm font-light text-espresso">
              {notice}
            </div>
          )}

          <div className="mt-10 grid grid-cols-1 gap-10 lg:grid-cols-12">
            <section className="border border-espresso/12 bg-white p-6 sm:p-8 lg:col-span-5">
              <h2 className="font-display text-xl font-normal uppercase tracking-[0.06em] text-espresso">
                Account Details
              </h2>

              <div className="mt-4 border-b border-espresso/10 pb-4 text-xs font-extralight text-espresso-soft">
                <span className="uppercase tracking-[0.14em]">Assigned Role: </span>
                <span className="font-light uppercase tracking-[0.12em] text-espresso">
                  {user.roles.join(', ').replace(/_/g, ' ')}
                </span>
              </div>

              <form onSubmit={handleProfileSave} className="mt-6 space-y-5">
                <div>
                  <label
                    htmlFor="profile-name"
                    className="block text-xs font-light uppercase tracking-[0.14em] text-espresso"
                  >
                    Full Name
                  </label>
                  <input
                    id="profile-name"
                    type="text"
                    required
                    value={profileName}
                    onChange={(e) => setProfileName(e.target.value)}
                    className="mt-2 min-h-[44px] w-full border border-espresso/20 bg-ivory/40 px-3.5 py-2.5 text-sm font-light text-espresso focus:border-espresso focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="profile-phone"
                    className="block text-xs font-light uppercase tracking-[0.14em] text-espresso"
                  >
                    Phone Number
                  </label>
                  <input
                    id="profile-phone"
                    type="tel"
                    value={profilePhone}
                    onChange={(e) => setProfilePhone(e.target.value)}
                    placeholder="0911 000 000"
                    className="mt-2 min-h-[44px] w-full border border-espresso/20 bg-ivory/40 px-3.5 py-2.5 text-sm font-light tabular-nums text-espresso focus:border-espresso focus:bg-white focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={savingProfile}
                  className="lusso-tap min-h-[46px] w-full bg-espresso px-6 py-3 text-xs font-light uppercase tracking-[0.18em] text-ivory transition-colors hover:bg-crimson disabled:opacity-60"
                >
                  {savingProfile ? 'Saving...' : 'Save Profile'}
                </button>
              </form>
            </section>

            <section className="border border-espresso/12 bg-white p-6 sm:p-8 lg:col-span-7">
              <h2 className="font-display text-xl font-normal uppercase tracking-[0.06em] text-espresso">
                Recent Orders
              </h2>

              {loadingOrders ? (
                <AccountOrdersSkeleton />
              ) : myOrders.length === 0 ? (
                <div className="mt-6 border border-espresso/10 bg-ivory/40 p-6 text-center">
                  <p className="text-sm font-extralight text-espresso-soft">
                    No orders are linked to this account yet.
                  </p>
                  <AppLink
                    to="/menu"
                    className="lusso-tap mt-4 inline-flex min-h-[44px] items-center bg-crimson px-6 py-2.5 text-xs font-light uppercase tracking-[0.16em] text-white transition-colors hover:bg-crimson-hover"
                  >
                    Explore Menu
                  </AppLink>
                </div>
              ) : (
                <ul className="mt-6 divide-y divide-espresso/10">
                  {myOrders.map((order) => (
                    <li key={order.orderReference} className="py-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <p className="text-sm font-light tracking-wide text-espresso">
                            {order.orderReference}
                          </p>
                          <p className="mt-0.5 text-xs font-extralight text-espresso-soft">
                            {formatAddisDateTime(order.createdAtIso)} · {order.fulfillmentLabel}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-sm font-light tabular-nums text-espresso">
                            {formatEtb(order.totalEtb ?? order.provisionalSubtotalEtb)}
                          </p>
                          <div className="mt-1.5 flex flex-wrap justify-end gap-1.5">
                            <OrderStatusLabel status={order.status} />
                            <PaymentStatusLabel status={order.paymentStatus || 'unpaid'} />
                          </div>
                        </div>
                      </div>

                      {order.trackingToken && (
                        <div className="mt-3">
                          <AppLink
                            to={`/track-order?token=${encodeURIComponent(order.trackingToken)}`}
                            className="text-xs font-light uppercase tracking-[0.15em] text-crimson underline underline-offset-4 hover:text-espresso"
                          >
                            View Tracking Status
                          </AppLink>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="py-14 lg:py-20">
      <div className="mx-auto max-w-xl px-6">
        <SectionHeading
          kicker="Optional Registration"
          title={
            mode === 'login'
              ? 'Sign In'
              : mode === 'register'
                ? 'Create Account'
                : 'Reset Password'
          }
          subtitle="Guest checkout is always available without registration. Sign in to save contact details and view past orders."
        />

        <div className="mt-8 border border-espresso/12 bg-white p-6 sm:p-8">
          <div className="flex border-b border-espresso/12">
            {(
              [
                { id: 'login', label: 'Sign In' },
                { id: 'register', label: 'Register' },
                { id: 'reset', label: 'Reset Password' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setMode(tab.id);
                  setError(null);
                  setNotice(null);
                }}
                className={`flex-1 pb-3 text-xs font-light uppercase tracking-[0.16em] transition-colors ${
                  mode === tab.id
                    ? 'border-b border-crimson text-crimson'
                    : 'text-espresso-soft hover:text-espresso'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {error && (
            <div role="alert" className="mt-5 border border-crimson/35 bg-ivory/60 p-3.5 text-xs font-light text-crimson">
              {error}
            </div>
          )}
          {notice && (
            <div role="status" className="mt-5 border border-gold/50 bg-ivory/60 p-3.5 text-xs font-light text-espresso">
              {notice}
            </div>
          )}

          <form onSubmit={handleAuthSubmit} className="mt-6 space-y-5">
            {mode === 'register' && (
              <>
                <div>
                  <label
                    htmlFor="auth-fullname"
                    className="block text-xs font-light uppercase tracking-[0.14em] text-espresso"
                  >
                    Full Name <span className="text-crimson">*</span>
                  </label>
                  <input
                    id="auth-fullname"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g., Selamawit Tadesse"
                    className="mt-2 min-h-[44px] w-full border border-espresso/20 bg-ivory/40 px-3.5 py-2.5 text-sm font-light text-espresso focus:border-espresso focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="auth-phone"
                    className="block text-xs font-light uppercase tracking-[0.14em] text-espresso"
                  >
                    Phone Number <span className="text-espresso-soft">(Optional)</span>
                  </label>
                  <input
                    id="auth-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="0911 000 000"
                    className="mt-2 min-h-[44px] w-full border border-espresso/20 bg-ivory/40 px-3.5 py-2.5 text-sm font-light tabular-nums text-espresso focus:border-espresso focus:bg-white focus:outline-none"
                  />
                </div>
              </>
            )}

            <div>
              <label
                htmlFor="auth-email"
                className="block text-xs font-light uppercase tracking-[0.14em] text-espresso"
              >
                Email Address <span className="text-crimson">*</span>
              </label>
              <input
                id="auth-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="guest@example.com"
                className="mt-2 min-h-[44px] w-full border border-espresso/20 bg-ivory/40 px-3.5 py-2.5 text-sm font-light text-espresso focus:border-espresso focus:bg-white focus:outline-none"
              />
            </div>

            {mode !== 'reset' && (
              <div>
                <label
                  htmlFor="auth-password"
                  className="block text-xs font-light uppercase tracking-[0.14em] text-espresso"
                >
                  Password <span className="text-crimson">*</span>
                </label>
                <input
                  id="auth-password"
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="mt-2 min-h-[44px] w-full border border-espresso/20 bg-ivory/40 px-3.5 py-2.5 text-sm font-light text-espresso focus:border-espresso focus:bg-white focus:outline-none"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="lusso-tap min-h-[48px] w-full bg-crimson px-8 py-3 text-xs font-light uppercase tracking-[0.18em] text-white transition-colors hover:bg-crimson-hover disabled:opacity-60"
            >
              {submitting
                ? 'Please Wait...'
                : mode === 'login'
                  ? 'Sign In'
                  : mode === 'register'
                    ? 'Create Account'
                    : 'Send Reset Instructions'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
