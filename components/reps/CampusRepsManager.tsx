'use client';

import { useEffect, useMemo, useState } from 'react';
import { Megaphone, RefreshCw, Search, ShieldCheck, Trash2, X } from 'lucide-react';
import { PageHeader } from '@/components/ui/PageHeader';
import { Panel } from '@/components/ui/Panel';
import { adminApiRequest } from '@/lib/apiClient';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/components/providers/ToastProvider';

type Props = {
  /** Super admins can pick any university; school admins are locked to their own. */
  canChooseSchool?: boolean;
};

type CampusRep = {
  id: string;
  createdAt: string;
  student: {
    id: string;
    fullName: string;
    email: string;
    matricNumber?: string | null;
    level?: string | null;
    department?: { name: string } | null;
  };
  school: { id: string; name: string };
  appointedBy?: { fullName: string } | null;
};

export function CampusRepsManager({ canChooseSchool = false }: Props) {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [schools, setSchools] = useState<any[]>([]);
  const [schoolId, setSchoolId] = useState('');
  const [reps, setReps] = useState<CampusRep[]>([]);
  const [loadingReps, setLoadingReps] = useState(true);

  const [search, setSearch] = useState('');
  const [results, setResults] = useState<any[]>([]);
  const [searching, setSearching] = useState(false);

  const [confirmAppoint, setConfirmAppoint] = useState<any | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<CampusRep | null>(null);
  const [busy, setBusy] = useState(false);

  const effectiveSchoolId = canChooseSchool ? schoolId : user?.schoolId || '';

  useEffect(() => {
    if (!canChooseSchool) return;
    adminApiRequest('/schools/public')
      .then((data) => Array.isArray(data) && setSchools(data))
      .catch(() => {});
  }, [canChooseSchool]);

  const loadReps = async () => {
    setLoadingReps(true);
    try {
      const qs = canChooseSchool && schoolId ? `?schoolId=${encodeURIComponent(schoolId)}` : '';
      const data = await adminApiRequest(`/admin/campus-reps${qs}`);
      setReps(Array.isArray(data) ? data : []);
    } catch (err: any) {
      showToast(err?.message || 'Failed to load campus reps', 'error');
    } finally {
      setLoadingReps(false);
    }
  };

  useEffect(() => {
    loadReps();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schoolId, canChooseSchool]);

  // Debounced student search within the chosen university.
  useEffect(() => {
    const q = search.trim();
    if (q.length < 2) {
      setResults([]);
      return;
    }
    const t = setTimeout(async () => {
      setSearching(true);
      try {
        let endpoint = `/admin/users?role=STUDENT&search=${encodeURIComponent(q)}`;
        if (effectiveSchoolId) endpoint += `&schoolId=${encodeURIComponent(effectiveSchoolId)}`;
        const data = await adminApiRequest(endpoint);
        setResults(Array.isArray(data) ? data.slice(0, 15) : []);
      } catch {
        setResults([]);
      } finally {
        setSearching(false);
      }
    }, 300);
    return () => clearTimeout(t);
  }, [search, effectiveSchoolId]);

  const repStudentIds = useMemo(() => new Set(reps.map((r) => r.student.id)), [reps]);

  const appoint = async () => {
    if (!confirmAppoint) return;
    setBusy(true);
    try {
      await adminApiRequest('/admin/campus-reps', {
        method: 'POST',
        body: JSON.stringify({ studentId: confirmAppoint.id }),
      });
      showToast(`${confirmAppoint.fullName || confirmAppoint.email} is now a Campus Rep`, 'success');
      setConfirmAppoint(null);
      setSearch('');
      loadReps();
    } catch (err: any) {
      showToast(err?.message || 'Failed to appoint campus rep', 'error');
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!confirmRemove) return;
    setBusy(true);
    try {
      await adminApiRequest(`/admin/campus-reps/${confirmRemove.id}`, { method: 'DELETE' });
      showToast(`${confirmRemove.student.fullName} is no longer a Campus Rep`, 'success');
      setConfirmRemove(null);
      loadReps();
    } catch (err: any) {
      showToast(err?.message || 'Failed to remove campus rep', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Campus Reps"
        subtitle="Campus reps post university-wide updates that appear in every student's Direct Feed. Class reps post to their own department and level in the Department tab."
        actions={
          <button
            onClick={loadReps}
            className="inline-flex h-10 items-center gap-2 rounded-xl border border-gray-200 bg-white px-4 text-xs font-semibold text-brand-navy hover:bg-surface"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
        }
      />

      {canChooseSchool && (
        <div className="flex flex-wrap items-center gap-3">
          <label className="text-xs font-semibold uppercase tracking-[0.15em] text-text-secondary">University</label>
          <select
            value={schoolId}
            onChange={(e) => setSchoolId(e.target.value)}
            className="h-10 min-w-[260px] rounded-xl border border-gray-200 bg-white px-3 text-sm"
          >
            <option value="">All universities</option>
            {schools.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
      )}

      <Panel title="Appoint a campus rep" subtitle="Search students by name, email or matric number.">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={canChooseSchool && !schoolId ? 'Search students in any university…' : 'Search students…'}
            className="h-11 w-full rounded-xl border border-gray-200 bg-white pl-9 pr-3 text-sm outline-none focus:border-brand-navy"
          />
        </div>

        {search.trim().length >= 2 && (
          <div className="mt-3 divide-y divide-gray-100 rounded-xl border border-gray-100">
            {searching ? (
              <p className="p-4 text-sm text-text-secondary">Searching…</p>
            ) : results.length === 0 ? (
              <p className="p-4 text-sm text-text-secondary">No students found.</p>
            ) : (
              results.map((s) => {
                const already = repStudentIds.has(s.id);
                return (
                  <div key={s.id} className="flex items-center justify-between gap-3 p-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-text-primary">{s.fullName}</p>
                      <p className="truncate text-xs text-text-secondary">
                        {s.email}
                        {s.matricNumber ? ` · ${s.matricNumber}` : ''}
                        {s.department?.name ? ` · ${s.department.name}` : ''}
                        {s.school?.name && canChooseSchool ? ` · ${s.school.name}` : ''}
                      </p>
                    </div>
                    {already ? (
                      <span className="shrink-0 rounded-full bg-brand-gold/20 px-3 py-1 text-[10px] font-bold text-brand-navy">
                        Campus Rep
                      </span>
                    ) : (
                      <button
                        onClick={() => setConfirmAppoint(s)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-brand-navy px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-navy-deep"
                      >
                        <ShieldCheck className="h-3.5 w-3.5" /> Appoint
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}
      </Panel>

      <Panel title={`Current campus reps${reps.length ? ` (${reps.length})` : ''}`}>
        {loadingReps ? (
          <p className="py-6 text-center text-sm text-text-secondary">Loading…</p>
        ) : reps.length === 0 ? (
          <div className="py-10 text-center">
            <Megaphone className="mx-auto h-8 w-8 text-text-muted" />
            <p className="mt-2 text-sm text-text-secondary">No campus reps yet. Appoint one above.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-gray-100 text-left text-[11px] font-semibold uppercase tracking-[0.2em] text-text-secondary">
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Department</th>
                  {canChooseSchool && <th className="px-4 py-3">University</th>}
                  <th className="px-4 py-3">Appointed</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {reps.map((r) => (
                  <tr key={r.id} className="border-b border-gray-100 text-sm hover:bg-surface">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-text-primary">{r.student.fullName}</p>
                      <p className="text-xs text-text-secondary">{r.student.email}</p>
                    </td>
                    <td className="px-4 py-3 text-text-secondary">
                      {r.student.department?.name || '—'}
                      {r.student.level ? ` · ${r.student.level}L` : ''}
                    </td>
                    {canChooseSchool && <td className="px-4 py-3 font-semibold text-text-primary">{r.school?.name}</td>}
                    <td className="px-4 py-3 text-xs text-text-secondary">
                      {new Date(r.createdAt).toLocaleDateString()}
                      {r.appointedBy?.fullName ? ` by ${r.appointedBy.fullName}` : ''}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => setConfirmRemove(r)}
                        className="inline-flex items-center gap-1 rounded-lg bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {(confirmAppoint || confirmRemove) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md space-y-4 rounded-[24px] bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h3 className="text-base font-bold text-brand-navy">
                {confirmAppoint ? 'Appoint Campus Rep' : 'Remove Campus Rep'}
              </h3>
              <button
                onClick={() => {
                  setConfirmAppoint(null);
                  setConfirmRemove(null);
                }}
                className="rounded-lg p-1 text-text-muted hover:bg-surface"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-sm leading-relaxed text-text-primary">
              {confirmAppoint ? (
                <>
                  Make <strong>{confirmAppoint.fullName || confirmAppoint.email}</strong> a Campus Rep? They will be able to
                  post updates to every student at {confirmAppoint.school?.name || 'their university'}, and will be notified in the app.
                </>
              ) : (
                <>
                  Remove <strong>{confirmRemove!.student.fullName}</strong> as a Campus Rep? They will no longer be able to
                  post campus-wide updates. Their earlier posts stay visible.
                </>
              )}
            </p>
            <div className="flex justify-end gap-3 pt-2">
              <button
                onClick={() => {
                  setConfirmAppoint(null);
                  setConfirmRemove(null);
                }}
                className="h-10 rounded-xl border border-gray-200 px-4 text-xs font-semibold text-text-secondary hover:bg-surface"
              >
                Cancel
              </button>
              <button
                onClick={confirmAppoint ? appoint : remove}
                disabled={busy}
                className={`h-10 rounded-xl px-5 text-xs font-bold text-white disabled:opacity-50 ${
                  confirmAppoint ? 'bg-brand-navy hover:bg-brand-navy-deep' : 'bg-rose-600 hover:bg-rose-700'
                }`}
              >
                {busy ? 'Saving…' : confirmAppoint ? 'Yes, appoint' : 'Yes, remove'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
