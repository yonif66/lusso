import React, { useCallback, useEffect, useState } from 'react';
import { Edit2, Plus, ShieldCheck, X } from 'lucide-react';
import {
  ErrorBanner,
  formatRoleList,
  LoadingTableSkeleton,
  ROLE_LABELS,
} from '../../components/admin/AdminShared';
import { adminRepository } from '../../services/adminRepository';
import { useAuth } from '../../state/AuthContext';
import type {
  AdminPermissionsSummary,
  StaffMemberRecord,
  StaffRoleCode,
  UserRoleCode,
} from '../../types/patisserie';

const STAFF_ROLE_OPTIONS: StaffRoleCode[] = [
  'owner_super_admin',
  'manager',
  'cashier',
  'kitchen_staff',
  'inventory_staff',
];

export function AdminStaffView({
  onToast,
}: {
  onToast: (type: 'success' | 'error', message: string) => void;
}) {
  const { user } = useAuth();
  const isOwner = Boolean(user?.roles.includes('owner_super_admin'));

  const [staff, setStaff] = useState<StaffMemberRecord[]>([]);
  const [permissions, setPermissions] = useState<AdminPermissionsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<StaffMemberRecord | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [selectedRole, setSelectedRole] = useState<UserRoleCode>('cashier');
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [staffList, perms] = await Promise.all([
        adminRepository.listStaff(),
        adminRepository.getPermissions(),
      ]);
      setStaff(staffList);
      setPermissions(perms);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load staff and permissions.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!modalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) setModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalOpen, saving]);

  const openCreate = () => {
    setEditing(null);
    setEmail('');
    setPassword('');
    setFullName('');
    setPhone('');
    setSelectedRole('cashier');
    setIsActive(true);
    setModalOpen(true);
  };

  const openEdit = (member: StaffMemberRecord) => {
    setEditing(member);
    setEmail(member.email);
    setFullName(member.fullName);
    setPhone(member.phone || '');
    setSelectedRole(member.roles[0] || 'cashier');
    setIsActive(member.isActive);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editing) {
        await adminRepository.updateStaff(editing.id, {
          fullName: fullName.trim(),
          phone: phone.trim() || null,
          roles: [selectedRole],
          isActive,
        });
        onToast('success', `Updated staff profile for ${fullName.trim()}.`);
      } else {
        await adminRepository.createStaff({
          email: email.trim(),
          password,
          fullName: fullName.trim(),
          phone: phone.trim() || null,
          roles: [selectedRole],
        });
        onToast('success', `Created staff account for ${fullName.trim()}.`);
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to save staff member.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border border-espresso/12 bg-white p-4">
        <div>
          <p className="text-xs text-espresso-soft">
            Role access is enforced on every backend REST endpoint. Only Owner / Super Admin accounts can create or modify staff role assignments.
          </p>
        </div>
        {isOwner && (
          <button
            type="button"
            onClick={openCreate}
            className="lusso-tap inline-flex min-h-[40px] items-center gap-2 bg-crimson px-5 py-2 text-xs uppercase tracking-[0.14em] text-white hover:bg-crimson-hover"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Add Staff Account</span>
          </button>
        )}
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}

      {loading ? (
        <LoadingTableSkeleton rows={5} columns={isOwner ? 5 : 4} />
      ) : (
        <>
          {/* Staff Roster */}
          <section className="border border-espresso/12 bg-white">
            <div className="border-b border-espresso/12 px-5 py-3.5">
              <h2 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
                Staff Directory ({staff.length})
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-espresso/12 bg-ivory/50 text-[11px] uppercase tracking-[0.12em] text-espresso-soft">
                    <th className="px-4 py-3">Staff Member</th>
                    <th className="px-4 py-3">Email</th>
                    <th className="px-4 py-3">Role</th>
                    <th className="px-4 py-3">Status</th>
                    {isOwner && <th className="px-4 py-3 text-right">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-espresso/8">
                  {staff.map((m) => (
                    <tr key={m.id}>
                      <td className="px-4 py-3 font-medium text-espresso">
                        {m.fullName}
                        {m.id === user?.id && (
                          <span className="ml-2 text-[10px] uppercase tracking-[0.12em] text-gold-muted">
                            (You)
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-espresso-soft">{m.email}</td>
                      <td className="px-4 py-3 text-espresso">{formatRoleList(m.roles)}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-block border px-2 py-0.5 text-[11px] uppercase tracking-[0.1em] ${
                            m.isActive
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                              : 'border-crimson/35 bg-crimson/5 text-crimson'
                          }`}
                        >
                          {m.isActive ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      {isOwner && (
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => openEdit(m)}
                            className="lusso-tap inline-flex min-h-[36px] items-center gap-1 border border-espresso/20 px-2.5 text-[11px] text-espresso hover:border-espresso"
                          >
                            <Edit2 className="h-3 w-3" aria-hidden="true" />
                            <span>Manage</span>
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Role Permission Matrix */}
          {permissions && (
            <section className="space-y-4">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-crimson" aria-hidden="true" />
                <h2 className="font-display text-lg uppercase tracking-[0.06em] text-espresso">
                  Role Permission Matrix
                </h2>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                {STAFF_ROLE_OPTIONS.map((roleCode) => {
                  const entry = permissions.matrix[roleCode];
                  return (
                    <div key={roleCode} className="border border-espresso/12 bg-white p-5 text-xs">
                      <h3 className="font-display text-base uppercase tracking-[0.06em] text-espresso">
                        {entry.label}
                      </h3>
                      <p className="mt-1 text-espresso-soft">{entry.summary}</p>
                      <ul className="mt-3 space-y-1.5 border-t border-espresso/10 pt-3 text-espresso">
                        {entry.capabilities.map((cap, idx) => (
                          <li key={idx}>· {cap}</li>
                        ))}
                      </ul>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </>
      )}

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-espresso/45 p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget && !saving) setModalOpen(false);
          }}
        >
          <div className="lusso-modal-enter w-full max-w-md bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-espresso/12 pb-3">
              <h2 className="font-display text-xl uppercase tracking-[0.06em] text-espresso">
                {editing ? `Manage ${editing.fullName}` : 'Add Staff Account'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 text-espresso-soft hover:text-espresso"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <form onSubmit={handleSave} className="mt-5 space-y-4 text-xs">
              <div>
                <label className="block uppercase tracking-[0.14em] text-espresso">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-sm"
                />
              </div>

              {!editing && (
                <>
                  <div>
                    <label className="block uppercase tracking-[0.14em] text-espresso">
                      Staff Email *
                    </label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block uppercase tracking-[0.14em] text-espresso">
                      Initial Password *
                    </label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-sm"
                    />
                  </div>
                </>
              )}

              <div>
                <label className="block uppercase tracking-[0.14em] text-espresso">
                  Phone Number
                </label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="0911 000 000"
                  className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-sm tabular-nums"
                />
              </div>

              <div>
                <label className="block uppercase tracking-[0.14em] text-espresso">
                  Assigned Role *
                </label>
                <select
                  value={selectedRole}
                  onChange={(e) => setSelectedRole(e.target.value as UserRoleCode)}
                  disabled={editing?.id === user?.id}
                  className="mt-1.5 min-h-[40px] w-full border border-espresso/20 px-3 text-xs"
                >
                  {STAFF_ROLE_OPTIONS.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABELS[r]}
                    </option>
                  ))}
                </select>
              </div>

              {editing && editing.id !== user?.id && (
                <label className="flex cursor-pointer items-center gap-2 text-sm text-espresso">
                  <input
                    type="checkbox"
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                    className="h-4 w-4 accent-espresso"
                  />
                  <span>Account Active</span>
                </label>
              )}

              <div className="flex justify-end gap-3 border-t border-espresso/12 pt-4">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[38px] border border-espresso/25 px-4 py-2 uppercase tracking-[0.14em]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[38px] bg-crimson px-5 py-2 uppercase tracking-[0.14em] text-white"
                >
                  {saving ? 'Saving...' : 'Save Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
