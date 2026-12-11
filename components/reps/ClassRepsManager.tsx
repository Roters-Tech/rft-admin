'use client';

import { useEffect, useMemo, useState } from 'react';
import { Search, ShieldCheck, Trash2, Users, X } from 'lucide-react';
import { Panel } from '@/components/ui/Panel';
import { adminApiRequest } from '@/lib/apiClient';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/components/providers/ToastProvider';

type Props = {
  canChooseSchool?: boolean;
  /** Selected university filter (super admin); ignored for school admins. */
  schoolId?: string;
};

type Assignment = {
  id: string;
  course?: { id: string; code: string; name: string } | null;
  student: {
    id: string;
    fullName: string;
    email: string;
    level?: string | null;
    school?: { id: string; name: string } | null;
    department?: { id: string; name: string } | null;
  };
};

type RepRow = {
  student: Assignment['student'];
  courses: string[];
};

export function ClassRepsManager({ canChooseSchool = false, schoolId = '' }: Props) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const effectiveSchoolId = canChooseSchool ? schoolId : user?.schoolId || '';

  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [results, setResults] = useState<any[]>([]);
  const [searching, setSearching] = useState(false);

  const [appointing, setAppointing] = useState<any | null>(null);
  const [courses, setCourses] = useState<any[]>([]);
  const [courseId, setCourseId] = useState('');
  const [revoking, setRevoking] = useState<RepRow | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const qs = canChooseSchool && schoolId ? `?schoolId=${encodeURIComponent(schoolId)}` : '';
      const data = await adminApiRequest(`/admin/class-reps${qs}`);
      setAssignments(Array.isArray(data) ? data : []);
    } catch (err: any) {
      showToast(err?.message || 'Failed to load class reps', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schoolId, canChooseSchool]);

  // One row per student, listing every course they represent.
  const reps: RepRow[] = useMemo(() => {
    const byStudent = new Map<string, RepRow>();
    for (const a of assignments) {
      const row = byStudent.get(a.student.id) || { student: a.student, courses: [] };
      if (a.course?.code && !row.courses.includes(a.course.code)) row.courses.push(a.course.code);
      byStudent.set(a.student.id, row);
    }
    return [...byStudent.values()];
  }, [assignments]);
  const repIds = useMemo(() => new Set(reps.map((r) => r.student.id)), [reps]);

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

  const openAppoint = async (student: any) => {
    setAppointing(student);
    setCourses([]);
    setCourseId('');
    const sid = student.school?.id || student.schoolId || effectiveSchoolId;
    if (!sid) return;
    try {
      const data = await adminApiRequest(`/courses/public?schoolId=${encodeURIComponent(sid)}`);
      const deptId = student.department?.id || student.departmentId;
      const list = (Array.isArray(data) ? data : []).filter(
        (c: any) => !deptId || (c.departmentId || c.department?.id) === deptId,
      );
      setCourses(list);
    } catch {
      setCourses([]);
    }
  };

  const appoint = async () => {
    if (!appointing) return;
    setBusy(true);
    try {
      await adminApiRequest('/admin/class-reps', {
        method: 'POST',
        body: JSON.stringify({ studentId: appointing.id, ...(courseId ? { courseId } : {}) }),
      });
      showToast(`${appointing.fullName || appointing.email} is now a Class Rep`, 'success');
      setAppointing(null);
      setSearch('');
      load();
    } catch (err: any) {
      showToast(err?.message || 'Failed to appoint class rep', 'error');
    } finally {
      setBusy(false);
    }
  };

  const revoke = async () => {
    if (!revoking) return;
    setBusy(true);
    try {
      await adminApiRequest(`/admin/class-reps/student/${revoking.student.id}`, { method: 'DELETE' });
      showToast(`${revoking.student.fullName} is no longer a Class Rep`, 'success');
      setRevoking(null);
      load();
    } catch (err: any) {
      showToast(err?.message || 'Failed to remove class rep', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <Panel
        title="Appoint a class rep"
        subtitle="Class reps post to students in their own department and level (the app's Department tab)."
      >
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search students by name, email or matric number…"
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
              results.map((s) => (
                <div key={s.id} className="flex items-center justify-between gap-3 p-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-text-primary">{s.fullName}</p>
                    <p className="truncate text-xs text-text-secondary">
                      {s.email}
                      {s.department?.name ? ` · ${s.department.name}` : ''}
                      {s.level ? ` · ${s.level}L` : ''}
                      {s.school?.name && canChooseSchool ? ` · ${s.school.name}` : ''}
                    </p>
                  </div>
                  {repIds.has(s.id) ? (
                    <span className="shrink-0 rounded-full bg-brand-gold/20 px-3 py-1 text-[10px] font-bold text-brand-navy">
                      Class Rep
                    </span>
                  ) : (
                    <button
                      onClick={() => openAppoint(s)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-brand-navy px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-navy-deep"
                    >
                      <ShieldCheck className="h-3.5 w-3.5" /> Appoint
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        )}
      </Panel>

      <Panel title={`Current class reps${reps.length ? ` (${reps.length})` : ''}`}>
        {loading ? (
          <p className="py-6 text-center text-sm text-text-secondary">Loading…</p>
        ) : reps.length === 0 ? (
          <div className="py-10 text-center">
            <Users className="mx-auto h-8 w-8 text-text-muted" />
            <p className="mt-2 text-sm text-text-secondary">No class reps yet. Appoint one above.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-gray-100 text-left text-[11px] font-semibold uppercase tracking-[0.2em] text-text-secondary">
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Department · Level</th>
                  {canChooseSchool && <th className="px-4 py-3">University</th>}
                  <th className="px-4 py-3">Courses</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {reps.map((r) => (
                  <tr key={r.student.id} className="border-b border-gray-100 text-sm hover:bg-surface">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-text-primary">{r.student.fullName}</p>
                      <p className="text-xs text-text-secondary">{r.student.email}</p>
                    </td>
                    <td className="px-4 py-3 text-text-secondary">
                      {r.student.department?.name || '—'}
                      {r.student.level ? ` · ${r.student.level}L` : ''}
                    </td>
                    {canChooseSchool && (
                      <td className="px-4 py-3 font-semibold text-text-primary">{r.student.school?.name || '—'}</td>
                    )}
                    <td className="px-4 py-3 text-xs text-text-secondary">{r.courses.join(', ') || '—'}</td>
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => setRevoking(r)}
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

      {(appointing || revoking) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md space-y-4 rounded-[24px] bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h3 className="text-base font-bold text-brand-navy">{appointing ? 'Appoint Class Rep' : 'Remove Class Rep'}</h3>
              <button
                onClick={() => {
                  setAppointing(null);
                  setRevoking(null);
                }}
                className="rounded-lg p-1 text-text-muted hover:bg-surface"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {appointing ? (
              <>
                <p className="text-sm leading-relaxed text-text-primary">
                  Make <strong>{appointing.fullName || appointing.email}</strong> a Class Rep? Their posts will reach students in{' '}
                  {appointing.department?.name || 'their department'}
                  {appointing.level ? `, ${appointing.level} Level` : ''}.
                </p>
                <label className="block text-xs font-semibold uppercase tracking-[0.15em] text-text-secondary">
                  Course they represent
                </label>
                <select
                  value={courseId}
                  onChange={(e) => setCourseId(e.target.value)}
                  className="h-10 w-full rounded-xl border border-gray-200 bg-white px-3 text-sm"
                >
                  <option value="">Pick automatically from their department</option>
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} — {c.name || c.title}
                      {c.level ? ` (${c.level}L)` : ''}
                    </option>
                  ))}
                </select>
              </>
            ) : (
              <p className="text-sm leading-relaxed text-text-primary">
                Remove <strong>{revoking!.student.fullName}</strong> as a Class Rep? They will no longer be able to post to their
                department. Their earlier posts stay visible.
              </p>
            )}

            <div className="flex justify-end gap-3 pt-2">
              <button
                onClick={() => {
                  setAppointing(null);
                  setRevoking(null);
                }}
                className="h-10 rounded-xl border border-gray-200 px-4 text-xs font-semibold text-text-secondary hover:bg-surface"
              >
                Cancel
              </button>
              <button
                onClick={appointing ? appoint : revoke}
                disabled={busy}
                className={`h-10 rounded-xl px-5 text-xs font-bold text-white disabled:opacity-50 ${
                  appointing ? 'bg-brand-navy hover:bg-brand-navy-deep' : 'bg-rose-600 hover:bg-rose-700'
                }`}
              >
                {busy ? 'Saving…' : appointing ? 'Yes, appoint' : 'Yes, remove'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
