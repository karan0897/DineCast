import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Building2, FileSearch, Plus, UserPlus } from 'lucide-react';
import { apiRequest } from '../api/client';
import type { AuditLog, Mess, User, UserRole } from '../types';

export function AdminPortal() {
  const [messes, setMesses] = useState<Mess[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [actionFilter, setActionFilter] = useState<string>('');

  // Create mess form
  const [messName, setMessName] = useState('');
  const [messLocation, setMessLocation] = useState('');

  // Create user / manager form
  const [userName, setUserName] = useState('');
  const [userEmail, setUserEmail] = useState('');
  const [userPassword, setUserPassword] = useState('DineCast@123');
  const [userRole, setUserRole] = useState<UserRole>('manager');
  const [userMessId, setUserMessId] = useState<string>('');

  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [mRes, uRes, aRes] = await Promise.all([
        apiRequest<{ messes: Mess[] }>('/messes'),
        apiRequest<{ users: User[] }>('/admin/users'),
        apiRequest<{ auditLogs: AuditLog[] }>(
          `/admin/audit-logs?limit=40${actionFilter ? `&action=${encodeURIComponent(actionFilter)}` : ''}`
        ),
      ]);
      setMesses(mRes.messes);
      setUsers(uRes.users);
      setAuditLogs(aRes.auditLogs);
      if (!userMessId && mRes.messes.length > 0) {
        setUserMessId(String(mRes.messes[0].id));
      }
    } catch {
      // handled silently
    }
  }, [actionFilter, userMessId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function handleCreateMess(e: FormEvent) {
    e.preventDefault();
    try {
      await apiRequest('/messes', {
        method: 'POST',
        body: JSON.stringify({ name: messName, location: messLocation }),
      });
      setMessName('');
      setMessLocation('');
      setToast({ type: 'ok', text: 'New dining hall created.' });
      await loadAll();
    } catch (err) {
      setToast({ type: 'err', text: err instanceof Error ? err.message : 'Failed to create mess' });
    }
  }

  async function handleCreateUser(e: FormEvent) {
    e.preventDefault();
    try {
      await apiRequest('/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          name: userName,
          email: userEmail,
          password: userPassword,
          role: userRole,
          messId: userRole === 'admin' || !userMessId ? null : Number(userMessId),
        }),
      });
      setUserName('');
      setUserEmail('');
      setToast({ type: 'ok', text: `Created ${userRole} account.` });
      await loadAll();
    } catch (err) {
      setToast({ type: 'err', text: err instanceof Error ? err.message : 'Failed to create user' });
    }
  }

  async function handleReassignMess(targetUserId: number, nextMessId: string) {
    try {
      await apiRequest(`/admin/users/${targetUserId}/assign-mess`, {
        method: 'PATCH',
        body: JSON.stringify({ messId: nextMessId ? Number(nextMessId) : null }),
      });
      setToast({ type: 'ok', text: 'Mess assignment updated.' });
      await loadAll();
    } catch (err) {
      setToast({ type: 'err', text: err instanceof Error ? err.message : 'Assignment failed' });
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <span className="text-xs font-bold uppercase tracking-widest text-terracotta-700">
          Admin Governance
        </span>
        <h1 className="font-display text-3xl font-bold text-espresso mt-1">
          Campus Halls, Managers & Audit Trail
        </h1>
      </div>

      {toast && (
        <div
          className={`rounded-2xl px-4 py-3 text-xs font-semibold border ${
            toast.type === 'ok'
              ? 'bg-sage-50 border-sage-200 text-sage-700'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {toast.text}
        </div>
      )}

      {/* Messes + Create User Grid */}
      <div className="grid lg:grid-cols-12 gap-6">
        {/* Create & List Messes */}
        <div className="lg:col-span-5 rounded-3xl bg-surface border border-stoneBorder p-6 shadow-sm space-y-5">
          <div className="flex items-center gap-2.5">
            <Building2 size={18} className="text-terracotta-600" />
            <h2 className="font-display text-xl font-bold">Dining Halls</h2>
          </div>

          <form onSubmit={handleCreateMess} className="space-y-3">
            <input
              type="text"
              required
              value={messName}
              onChange={(e) => setMessName(e.target.value)}
              placeholder="Hall name (e.g., Lotus Dining)"
              className="w-full rounded-xl border border-stoneBorder bg-canvas px-3.5 py-2 text-sm"
            />
            <div className="flex gap-2">
              <input
                type="text"
                required
                value={messLocation}
                onChange={(e) => setMessLocation(e.target.value)}
                placeholder="Campus location"
                className="flex-1 rounded-xl border border-stoneBorder bg-canvas px-3.5 py-2 text-sm"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-xl bg-terracotta-600 hover:bg-terracotta-700 text-white text-xs font-semibold px-4 py-2"
              >
                <Plus size={14} /> Add
              </button>
            </div>
          </form>

          <div className="space-y-2 pt-2 border-t border-stoneBorder">
            {messes.map((m) => (
              <div
                key={m.id}
                className="flex items-center justify-between rounded-xl bg-canvas border border-stoneBorder px-3.5 py-2.5"
              >
                <div>
                  <div className="text-sm font-bold text-espresso">{m.name}</div>
                  <div className="text-xs text-stone-500">{m.location}</div>
                </div>
                <span className="font-mono text-xs text-stone-400">#{m.id}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Create & Assign Users */}
        <div className="lg:col-span-7 rounded-3xl bg-surface border border-stoneBorder p-6 shadow-sm space-y-5">
          <div className="flex items-center gap-2.5">
            <UserPlus size={18} className="text-terracotta-600" />
            <h2 className="font-display text-xl font-bold">Create & Assign Managers</h2>
          </div>

          <form onSubmit={handleCreateUser} className="grid sm:grid-cols-2 gap-3">
            <input
              type="text"
              required
              value={userName}
              onChange={(e) => setUserName(e.target.value)}
              placeholder="Full name"
              className="rounded-xl border border-stoneBorder bg-canvas px-3.5 py-2 text-sm"
            />
            <input
              type="email"
              required
              value={userEmail}
              onChange={(e) => setUserEmail(e.target.value)}
              placeholder="Email address"
              className="rounded-xl border border-stoneBorder bg-canvas px-3.5 py-2 text-sm"
            />
            <input
              type="password"
              required
              minLength={6}
              value={userPassword}
              onChange={(e) => setUserPassword(e.target.value)}
              placeholder="Temporary password"
              className="rounded-xl border border-stoneBorder bg-canvas px-3.5 py-2 text-sm"
            />
            <div className="flex gap-2">
              <select
                value={userRole}
                onChange={(e) => setUserRole(e.target.value as UserRole)}
                className="rounded-xl border border-stoneBorder bg-canvas px-3 py-2 text-sm capitalize"
              >
                <option value="manager">Manager</option>
                <option value="student">Student</option>
                <option value="admin">Admin</option>
              </select>
              <select
                value={userMessId}
                disabled={userRole === 'admin'}
                onChange={(e) => setUserMessId(e.target.value)}
                className="flex-1 rounded-xl border border-stoneBorder bg-canvas px-3 py-2 text-sm disabled:opacity-50"
              >
                <option value="">No Hall</option>
                {messes.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <button
                type="submit"
                className="rounded-xl bg-espresso hover:bg-stone-800 text-white text-xs font-semibold px-5 py-2.5"
              >
                Create User Account
              </button>
            </div>
          </form>

          <div className="overflow-x-auto pt-2 border-t border-stoneBorder">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-stoneBorder text-stone-500 uppercase tracking-wider text-[10px]">
                  <th className="py-2 pr-3">Name</th>
                  <th className="py-2 pr-3">Role</th>
                  <th className="py-2">Assigned Hall</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stoneBorder">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="py-2.5 pr-3">
                      <div className="font-bold text-espresso">{u.name}</div>
                      <div className="text-[11px] font-mono text-stone-500">{u.email}</div>
                    </td>
                    <td className="py-2.5 pr-3">
                      <span className="px-2 py-0.5 rounded bg-[#F3EDE3] text-stone-800 font-semibold uppercase text-[10px]">
                        {u.role}
                      </span>
                    </td>
                    <td className="py-2.5">
                      {u.role === 'admin' ? (
                        <span className="text-stone-400">All Campus Halls</span>
                      ) : (
                        <select
                          value={u.messId ? String(u.messId) : ''}
                          onChange={(e) => handleReassignMess(u.id, e.target.value)}
                          className="rounded-lg border border-stoneBorder bg-canvas px-2.5 py-1 text-xs"
                        >
                          <option value="">Unassigned</option>
                          {messes.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name}
                            </option>
                          ))}
                        </select>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Audit Logs */}
      <div className="rounded-3xl bg-surface border border-stoneBorder p-6 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-stoneBorder pb-4 mb-4">
          <div className="flex items-center gap-2.5">
            <FileSearch size={18} className="text-terracotta-600" />
            <h2 className="font-display text-xl font-bold">Audit Logs</h2>
          </div>
          <select
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className="rounded-xl border border-stoneBorder bg-canvas px-3 py-1.5 text-xs font-mono"
          >
            <option value="">All Actions</option>
            <option value="MESS_CREATED">MESS_CREATED</option>
            <option value="USER_CREATED_BY_ADMIN">USER_CREATED_BY_ADMIN</option>
            <option value="USER_MESS_ASSIGNED">USER_MESS_ASSIGNED</option>
            <option value="MENU_CREATED">MENU_CREATED</option>
            <option value="MENU_UPDATED">MENU_UPDATED</option>
            <option value="FEEDBACK_SUBMITTED">FEEDBACK_SUBMITTED</option>
            <option value="WASTE_AUDIT_LOGGED">WASTE_AUDIT_LOGGED</option>
            <option value="REPORT_EXPORTED_CSV">REPORT_EXPORTED_CSV</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-stoneBorder text-stone-500 uppercase tracking-wider text-[10px]">
                <th className="py-2 pr-3">Timestamp</th>
                <th className="py-2 pr-3">Action</th>
                <th className="py-2 pr-3">Actor</th>
                <th className="py-2 pr-3">Hall</th>
                <th className="py-2">Metadata</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stoneBorder">
              {auditLogs.map((log) => (
                <tr key={log.id}>
                  <td className="py-2.5 pr-3 font-mono text-[11px] text-stone-500 whitespace-nowrap">
                    {new Date(log.createdAt).toLocaleString()}
                  </td>
                  <td className="py-2.5 pr-3">
                    <span className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded bg-terracotta-50 text-terracotta-700">
                      {log.action}
                    </span>
                  </td>
                  <td className="py-2.5 pr-3 font-medium">{log.actorName}</td>
                  <td className="py-2.5 pr-3 text-stone-600">{log.messName ?? '—'}</td>
                  <td className="py-2.5 font-mono text-[11px] text-stone-500 max-w-xs truncate">
                    {JSON.stringify(log.metadata)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
