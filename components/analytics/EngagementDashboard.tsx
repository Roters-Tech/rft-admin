'use client';

import { ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  ReferenceLine,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { adminApiRequest } from '@/lib/apiClient';

// ─── Chart styling ────────────────────────────────────────────────────────────
// Two-series palette validated for colour-blind separation (dataviz validator).
const SERIES_1 = '#3b5bdb';
const SERIES_2 = '#d9822b';
const AXIS_TICK = { fill: '#6b7280', fontSize: 11 };
const GRID = '#eef1fb';

// ─── Types (mirror GET /admin/analytics/engagement) ──────────────────────────
interface GroupStat {
  key: string;
  label: string;
  sublabel?: string | null;
  registered: number;
  activeLast7: number;
  activeLast30: number;
  returning: number;
  consistent: number;
}

interface Payments {
  purchases: number;
  revenue: number;
  buyers: number;
  attempts: number;
  incomplete: number;
  incompleteValue: number;
  completionRate: number | null;
  allTime: { purchases: number; revenue: number; buyers: number };
  series: { day: string; revenue: number; purchases: number; incomplete: number }[];
  byType: { contentType: string; purchases: number; revenue: number; incomplete: number }[];
  top: {
    itemId: string;
    title: string;
    deleted: boolean;
    contentType: string | null;
    courseCode: string | null;
    price: number;
    purchases: number;
    buyers: number;
    revenue: number;
    incomplete: number;
  }[];
  byDepartment: { department: string; buyers: number; purchases: number; revenue: number }[];
  recent: { id: string; student: string; title: string; contentType: string | null; amount: number; status: 'success' | 'incomplete'; createdAt: string }[];
}

interface Engagement {
  today: string;
  generatedAt: string;
  range: { days: number; from: string; to: string };
  tracking: { activitySince: string | null; liveSince: string | null; appEventsSince: string | null };
  overview: {
    totalStudents: number;
    newStudentsLast7: number;
    newStudentsLast30: number;
    dau: number;
    wau: number;
    mau: number;
    stickiness: number | null;
    returningLast30: number;
    consistentLast4Weeks: number;
    inactive: number;
    neverActive: number;
  };
  activeSeries: { day: string; dau: number; wau: number; newSignups: number; tracked: boolean; reconstructed: boolean }[];
  registrations: { byDepartment: GroupStat[]; byLevel: GroupStat[]; byFaculty: GroupStat[] };
  frequency: { label: string; students: number }[];
  retention: {
    nextDayRate: number | null;
    nextDayBase: number;
    nextWeekRate: number | null;
    nextWeekBase: number;
    nextDay: { day: string; active: number; returned: number; rate: number | null; complete: boolean }[];
    nextWeek: { from: string; to: string; active: number; returned: number; rate: number | null; complete: boolean; partial: boolean }[];
    newStudents: {
      d1Rate: number | null;
      d1Base: number;
      week1Rate: number | null;
      week1Base: number;
      cohorts: { day: string; signups: number; d1: number; week1: number; d1Mature: boolean; week1Mature: boolean }[];
    };
  };
  inactive: {
    thresholdDays: number;
    count: number;
    neverActive: number;
    dormant: number;
    students: {
      id: string;
      name: string;
      email: string;
      matricNumber: string | null;
      department: string | null;
      level: string;
      registeredAt: string;
      lastSeenAt: string | null;
    }[];
  };
  usage: {
    sections: { section: string; visits: number; users: number; totalMinutes: number; avgSecondsPerVisit: number }[];
    screens: { section: string; screen: string; visits: number; users: number; totalMinutes: number }[];
    sessions: {
      count: number;
      users: number;
      avgSeconds: number;
      medianSeconds: number;
      avgSecondsPerUserPerDay: number;
      sessionsPerUser: number;
      totalHours: number;
    };
    sessionSeries: { day: string; sessions: number; users: number; avgSeconds: number; totalMinutes: number }[];
  };
  materials: {
    views: number;
    viewers: number;
    previews: number;
    failedViews: number;
    downloads: number;
    downloaders: number;
    allTime: { views: number; viewers: number; previews: number; failedViews: number; downloads: number; downloaders: number };
    series: { day: string; views: number; downloads: number; previews: number; failed: number }[];
    byType: { contentType: string; views: number; downloads: number }[];
    top: {
      contentId: string | null;
      title: string;
      contentType: string | null;
      courseCode: string | null;
      views: number;
      previews: number;
      downloads: number;
      viewers: number;
    }[];
  };
  payments: Payments;
}

// ─── Formatting ───────────────────────────────────────────────────────────────
const nf = new Intl.NumberFormat('en-NG');
const fmt = (n: number | null | undefined) => (n == null ? '—' : nf.format(n));
const naira = (n: number | null | undefined) => (n == null ? '—' : `₦${nf.format(n)}`);
const pct = (n: number | null | undefined) => (n == null ? '—' : `${n}%`);
const share = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : '—');

function fmtDuration(seconds: number | null | undefined) {
  if (!seconds) return '0s';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.round(seconds % 60);
  if (h) return `${h}h ${m}m`;
  if (m) return s ? `${m}m ${s}s` : `${m}m`;
  return `${s}s`;
}

function fmtDay(day: string) {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

function fmtDateTime(iso: string | null) {
  if (!iso) return 'Never (since tracking began)';
  return new Date(iso).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Africa/Lagos',
  });
}

const typeLabel = (t: string | null) =>
  t === 'past_question' ? 'Past question' : t === 'resource' ? 'Course material' : t ? t.replace(/_/g, ' ') : 'Unknown';

// ─── Building blocks ─────────────────────────────────────────────────────────
function Panel({ title, subtitle, children, action }: { title: string; subtitle?: ReactNode; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="rounded-[28px] border border-[#ebeefd] bg-white px-6 py-6 shadow-[0_10px_30px_rgba(15,30,90,0.05)]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-brand-navy">{title}</h2>
          {subtitle && <p className="mt-1 max-w-3xl text-sm leading-6 text-text-secondary">{subtitle}</p>}
        </div>
        {action}
      </div>
      <div className="mt-5 space-y-6">{children}</div>
    </section>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-[#eef1fb] bg-white p-4">
      <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-text-muted">{label}</p>
      <p className="mt-2 font-display text-[28px] font-bold leading-tight text-brand-navy">{value}</p>
      {hint && <p className="mt-1 text-xs leading-5 text-text-secondary">{hint}</p>}
    </div>
  );
}

function StatGrid({ children }: { children: ReactNode }) {
  return <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{children}</div>;
}

function ChartCard({ title, children, empty }: { title: string; children: ReactNode; empty?: string | false }) {
  return (
    <div className="rounded-2xl border border-[#eef1fb] bg-[#fbfcff] p-4">
      <p className="text-sm font-semibold text-brand-navy">{title}</p>
      {empty ? (
        <div className="flex h-[220px] items-center justify-center px-6 text-center text-sm text-text-muted">{empty}</div>
      ) : (
        <div className="mt-3 h-[240px] w-full">{children}</div>
      )}
    </div>
  );
}

function DataTable({
  columns,
  rows,
  empty,
  compact = false,
}: {
  columns: { label: string; align?: 'right' }[];
  rows: ReactNode[][];
  empty: string;
  compact?: boolean;
}) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-[#eef1fb]">
      <table className={`w-full text-left text-sm ${compact ? '' : 'min-w-[560px]'}`}>
        <thead className="bg-[#f8faff] text-[11px] uppercase tracking-[0.12em] text-text-muted">
          <tr>
            {columns.map((c) => (
              <th key={c.label} className={`px-4 py-3 font-semibold ${c.align === 'right' ? 'text-right' : ''}`}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[#eef1fb]">
          {rows.length === 0 ? (
            <tr>
              <td colSpan={columns.length} className="px-4 py-6 text-center text-text-muted">
                {empty}
              </td>
            </tr>
          ) : (
            rows.map((r, i) => (
              <tr key={i} className="text-text-primary">
                {r.map((cell, j) => (
                  <td key={j} className={`px-4 py-3 ${columns[j]?.align === 'right' ? 'text-right tabular-nums' : ''}`}>
                    {cell}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

function Segmented<T extends string | number>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="inline-flex rounded-xl border border-gray-200 bg-white p-0.5">
      {options.map((o) => (
        <button
          key={String(o.value)}
          onClick={() => onChange(o.value)}
          className={`rounded-[10px] px-3 py-1.5 text-xs font-semibold transition ${
            value === o.value ? 'bg-brand-navy text-white' : 'text-text-secondary hover:bg-surface'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const tooltipStyle = {
  contentStyle: { borderRadius: 12, border: '1px solid #e5e7eb', fontSize: 12 },
  labelStyle: { color: '#0f1e5a', fontWeight: 600 },
};

// ─── Dashboard ───────────────────────────────────────────────────────────────
const TABS = [
  { key: 'users', label: 'Users' },
  { key: 'retention', label: 'Retention' },
  { key: 'usage', label: 'App usage' },
  { key: 'materials', label: 'Materials' },
  { key: 'payments', label: 'Payments' },
] as const;
type TabKey = (typeof TABS)[number]['key'];

export function EngagementDashboard({ canChooseSchool }: { canChooseSchool: boolean }) {
  const [data, setData] = useState<Engagement | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const [inactiveDays, setInactiveDays] = useState<3 | 7 | 14 | 30>(7);
  const [schoolId, setSchoolId] = useState('');
  const [schools, setSchools] = useState<{ id: string; name: string }[]>([]);
  const [groupBy, setGroupBy] = useState<'department' | 'level' | 'faculty'>('department');
  const [tab, setTab] = useState<TabKey>('users');


  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ days: String(days), inactiveDays: String(inactiveDays) });
      if (schoolId) params.set('schoolId', schoolId);
      setData(await adminApiRequest<Engagement>(`/admin/analytics/engagement?${params}`));
    } catch (err: any) {
      setError(err?.message || 'Could not load analytics.');
    } finally {
      setLoading(false);
    }
  }, [days, inactiveDays, schoolId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!canChooseSchool) return;
    adminApiRequest<any[]>('/admin/schools')
      .then((list) => {
        if (Array.isArray(list)) {
          setSchools(list.filter((s) => s.status !== 'deleted').map((s) => ({ id: s.id, name: s.name })));
        }
      })
      .catch(() => {});
  }, [canChooseSchool]);

  const groups = useMemo(() => {
    if (!data) return [];
    return groupBy === 'department'
      ? data.registrations.byDepartment
      : groupBy === 'level'
        ? data.registrations.byLevel
        : data.registrations.byFaculty;
  }, [data, groupBy]);

  const trackedSeries = data?.activeSeries.filter((d) => d.tracked) ?? [];
  const liveSince = data?.tracking.liveSince ?? null;
  const hasReconstructed = !!(liveSince && data?.tracking.activitySince && data.tracking.activitySince < liveSince);
  const appEventsMsg = 'No data recorded for this period yet.';

  return (
    <div className="space-y-6">
      {/* Header + filters */}
      <div className="rounded-[28px] border border-[#ebeefd] bg-white px-6 py-6 shadow-[0_10px_30px_rgba(15,30,90,0.05)]">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="font-display text-[34px] font-bold tracking-[-0.03em] text-brand-navy">Student Engagement</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-text-secondary">
              Registrations, active users, retention, app usage and material views, from live backend data. Days follow
              Lagos time (WAT).
            </p>
          </div>
          <button
            onClick={load}
            disabled={loading}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white px-3 text-xs font-semibold text-text-secondary hover:bg-surface"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <Segmented
            value={days}
            onChange={setDays}
            options={[
              { value: 7, label: 'Last 7 days' },
              { value: 30, label: 'Last 30 days' },
              { value: 90, label: 'Last 90 days' },
            ]}
          />
          {canChooseSchool && (
            <select
              value={schoolId}
              onChange={(e) => setSchoolId(e.target.value)}
              className="h-9 rounded-xl border border-gray-200 bg-white px-3 text-xs font-semibold text-text-secondary"
            >
              <option value="">All schools</option>
              {schools.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          )}
          {data && (
            <span className="text-xs text-text-muted">Updated {fmtDateTime(data.generatedAt)}</span>
          )}
        </div>

        {error && (
          <div className="mt-5 rounded-2xl border border-status-critical-bg bg-status-critical-bg px-4 py-3 text-sm text-status-critical">
            {error}
          </div>
        )}
      </div>

      {data && (
        <>
          <nav className="flex gap-1 overflow-x-auto rounded-2xl border border-[#ebeefd] bg-white p-1.5 shadow-[0_10px_30px_rgba(15,30,90,0.05)]" role="tablist">
            {TABS.map((t) => (
              <button
                key={t.key}
                role="tab"
                aria-selected={tab === t.key}
                onClick={() => setTab(t.key)}
                className={`flex-1 whitespace-nowrap rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
                  tab === t.key ? 'bg-brand-navy text-white' : 'text-text-secondary hover:bg-surface'
                }`}
              >
                {t.label}
              </button>
            ))}
          </nav>

          {/* 1. Registrations and active users */}
          {tab === 'users' && (
          <Panel
            title="Registrations & active users"
            subtitle="A student is active on a day if they used the app while signed in. Returning = active on 2+ different days in the last 30. Consistent = active in at least 3 of the last 4 weeks."
          >
            <StatGrid>
              <Stat
                label="Registered students"
                value={fmt(data.overview.totalStudents)}
                hint={`${fmt(data.overview.newStudentsLast7)} new this week · ${fmt(data.overview.newStudentsLast30)} in 30 days`}
              />
              <Stat label="Daily active (DAU)" value={fmt(data.overview.dau)} hint="Active today" />
              <Stat label="Weekly active (WAU)" value={fmt(data.overview.wau)} hint={`Last 7 days · ${share(data.overview.wau, data.overview.totalStudents)} of students`} />
              <Stat label="Monthly active (MAU)" value={fmt(data.overview.mau)} hint={`Last 30 days · ${share(data.overview.mau, data.overview.totalStudents)} of students`} />
              <Stat label="Stickiness (DAU ÷ MAU)" value={pct(data.overview.stickiness)} hint="Share of monthly users who came today" />
              <Stat label="Returning students" value={fmt(data.overview.returningLast30)} hint="Active on 2+ days in last 30" />
              <Stat label="Consistent students" value={fmt(data.overview.consistentLast4Weeks)} hint="Active in 3+ of the last 4 weeks" />
              <Stat label="Inactive students" value={fmt(data.overview.inactive)} hint={`No activity in last ${data.inactive.thresholdDays} days`} />
            </StatGrid>

            <div className="grid gap-4 xl:grid-cols-2">
              <ChartCard title="Daily and weekly active students" empty={trackedSeries.length === 0 && 'No activity recorded in this period yet.'}>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={trackedSeries} margin={{ top: 8, right: 12, bottom: 0, left: -16 }}>
                    <CartesianGrid stroke={GRID} vertical={false} />
                    <XAxis dataKey="day" tickFormatter={fmtDay} tick={AXIS_TICK} axisLine={false} tickLine={false} minTickGap={24} />
                    <YAxis allowDecimals={false} tick={AXIS_TICK} axisLine={false} tickLine={false} />
                    <Tooltip
                      {...tooltipStyle}
                      labelFormatter={(d) =>
                        `${fmtDay(String(d))}${liveSince && String(d) < liveSince ? ' (reconstructed, minimum)' : ''}`
                      }
                    />
                    <Legend iconType="plainline" wrapperStyle={{ fontSize: 12 }} />
                    {hasReconstructed && trackedSeries.some((d) => d.day === liveSince) && (
                      <ReferenceLine
                        x={liveSince!}
                        stroke="#9ca3af"
                        strokeDasharray="4 4"
                        label={{ value: 'Live tracking', position: 'insideTopLeft', fill: '#6b7280', fontSize: 11 }}
                      />
                    )}
                    <Line type="monotone" dataKey="dau" name="Daily active" stroke={SERIES_1} strokeWidth={2} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: '#fff' }} />
                    <Line type="monotone" dataKey="wau" name="Weekly active (rolling 7 days)" stroke={SERIES_2} strokeWidth={2} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: '#fff' }} />
                  </LineChart>
                </ResponsiveContainer>
              </ChartCard>

              <ChartCard title="How many days students used the app (last 30 days)" empty={data.overview.totalStudents === 0 && 'No students yet.'}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.frequency} margin={{ top: 8, right: 12, bottom: 0, left: -16 }}>
                    <CartesianGrid stroke={GRID} vertical={false} />
                    <XAxis dataKey="label" tick={AXIS_TICK} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} tick={AXIS_TICK} axisLine={false} tickLine={false} />
                    <Tooltip {...tooltipStyle} cursor={{ fill: '#f0f4ff' }} />
                    <Bar dataKey="students" name="Students" fill={SERIES_1} radius={[4, 4, 0, 0]} maxBarSize={48} />
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>
            </div>

            <div>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm font-semibold text-brand-navy">Registrations and return rate by group</p>
                <Segmented
                  value={groupBy}
                  onChange={setGroupBy}
                  options={[
                    { value: 'department', label: 'Department' },
                    { value: 'level', label: 'Level' },
                    { value: 'faculty', label: 'Faculty' },
                  ]}
                />
              </div>
              <DataTable
                empty="No registered students."
                columns={[
                  { label: groupBy === 'department' ? 'Department' : groupBy === 'level' ? 'Level' : 'Faculty' },
                  { label: 'Registered', align: 'right' },
                  { label: 'Active 7d', align: 'right' },
                  { label: 'Active 30d', align: 'right' },
                  { label: 'Returning', align: 'right' },
                  { label: 'Consistent', align: 'right' },
                  { label: '% active 7d', align: 'right' },
                ]}
                rows={groups.map((g) => [
                  <div key="l">
                    <p className="font-medium">{g.label}</p>
                    {g.sublabel && <p className="text-xs text-text-muted">{g.sublabel}</p>}
                  </div>,
                  fmt(g.registered),
                  fmt(g.activeLast7),
                  fmt(g.activeLast30),
                  fmt(g.returning),
                  fmt(g.consistent),
                  share(g.activeLast7, g.registered),
                ])}
              />
            </div>
          </Panel>
          )}

          {/* 2. Retention and inactivity */}
          {tab === 'retention' && (
          <Panel
            title="Retention & inactive students"
            subtitle="Next-day return: of students active on a day, the share who came back the following day. Next-week return: of students active in a 7-day week, the share who came back the week after."
          >
            <StatGrid>
              <Stat label="Next-day return" value={pct(data.retention.nextDayRate)} hint={data.retention.nextDayBase ? `Last 7 complete days · ${fmt(data.retention.nextDayBase)} student-days` : 'Not enough data yet'} />
              <Stat label="Next-week return" value={pct(data.retention.nextWeekRate)} hint={data.retention.nextWeekBase ? `Last full week · ${fmt(data.retention.nextWeekBase)} students` : 'Needs 2 full weeks of tracking'} />
              <Stat label="New students back next day" value={pct(data.retention.newStudents.d1Rate)} hint={data.retention.newStudents.d1Base ? `Of ${fmt(data.retention.newStudents.d1Base)} who signed up in the last 30 days` : 'No new sign-ups tracked yet'} />
              <Stat label="New students back in week 1" value={pct(data.retention.newStudents.week1Rate)} hint={data.retention.newStudents.week1Base ? `Of ${fmt(data.retention.newStudents.week1Base)} sign-ups at least 8 days old` : 'No sign-ups old enough yet'} />
            </StatGrid>

            <div className="grid gap-4 xl:grid-cols-2">
              <ChartCard title="Next-day return rate by day" empty={data.retention.nextDay.length === 0 && 'Shows once there are at least two days of tracking.'}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.retention.nextDay} margin={{ top: 8, right: 12, bottom: 0, left: -16 }}>
                    <CartesianGrid stroke={GRID} vertical={false} />
                    <XAxis dataKey="day" tickFormatter={fmtDay} tick={AXIS_TICK} axisLine={false} tickLine={false} minTickGap={16} />
                    <YAxis domain={[0, 100]} unit="%" tick={AXIS_TICK} axisLine={false} tickLine={false} />
                    <Tooltip
                      {...tooltipStyle}
                      cursor={{ fill: '#f0f4ff' }}
                      labelFormatter={(d) => fmtDay(String(d))}
                      formatter={(_v, _n, item: any) => {
                        const p = item.payload;
                        return [`${pct(p.rate)} (${p.returned} of ${p.active})${p.complete ? '' : ' · today still in progress'}`, 'Came back next day'];
                      }}
                    />
                    <Bar dataKey="rate" name="Next-day return" fill={SERIES_1} radius={[4, 4, 0, 0]} maxBarSize={32} />
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>

              <div className="space-y-2">
                <p className="text-sm font-semibold text-brand-navy">Week-over-week return</p>
                <DataTable
                  compact
                  empty="Shows once there is a full week of tracking."
                  columns={[{ label: 'Week' }, { label: 'Active', align: 'right' }, { label: 'Came back', align: 'right' }, { label: 'Rate', align: 'right' }]}
                  rows={[...data.retention.nextWeek].reverse().map((w) => [
                    <span key="w">
                      {fmtDay(w.from)} – {fmtDay(w.to)}
                      {!w.complete && <span className="ml-2 text-xs text-text-muted">next week in progress</span>}
                      {w.partial && <span className="ml-2 text-xs text-text-muted">partly before tracking</span>}
                    </span>,
                    fmt(w.active),
                    fmt(w.returned),
                    pct(w.rate),
                  ])}
                />
              </div>
            </div>

            <div>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-brand-navy">
                    Inactive students: {fmt(data.inactive.count)}
                  </p>
                  <p className="text-xs text-text-secondary">
                    {fmt(data.inactive.dormant)} used the app before but stopped · {fmt(data.inactive.neverActive)} have not
                    been active since tracking began
                  </p>
                </div>
                <Segmented
                  value={inactiveDays}
                  onChange={setInactiveDays}
                  options={[
                    { value: 3, label: '3 days' },
                    { value: 7, label: '7 days' },
                    { value: 14, label: '14 days' },
                    { value: 30, label: '30 days' },
                  ]}
                />
              </div>
              <div className="max-h-[420px] overflow-y-auto">
                <DataTable
                  empty="Every student has been active recently."
                  columns={[{ label: 'Student' }, { label: 'Department' }, { label: 'Level' }, { label: 'Registered' }, { label: 'Last active' }]}
                  rows={data.inactive.students.map((s) => [
                    <div key="s">
                      <p className="font-medium">{s.name}</p>
                      <p className="text-xs text-text-muted">{s.matricNumber || s.email}</p>
                    </div>,
                    s.department || '—',
                    s.level,
                    fmtDay(s.registeredAt.slice(0, 10)),
                    <span key="l" className={s.lastSeenAt ? '' : 'text-text-muted'}>
                      {fmtDateTime(s.lastSeenAt)}
                    </span>,
                  ])}
                />
              </div>
            </div>
          </Panel>
          )}

          {/* 3. App sections and time spent */}
          {tab === 'usage' && (
          <Panel
            title="App sections & time spent"
            subtitle={`Only time with the app open on screen counts. Range: ${fmtDay(data.range.from)} – ${fmtDay(data.range.to)}.`}
          >
            <StatGrid>
              <Stat label="Average session" value={fmtDuration(data.usage.sessions.avgSeconds)} hint={`Median ${fmtDuration(data.usage.sessions.medianSeconds)}`} />
              <Stat label="Time per student per day" value={fmtDuration(data.usage.sessions.avgSecondsPerUserPerDay)} hint="Average on days they used the app" />
              <Stat label="Sessions" value={fmt(data.usage.sessions.count)} hint={`${data.usage.sessions.sessionsPerUser} per student · ${fmt(data.usage.sessions.users)} students`} />
              <Stat label="Total time in app" value={`${data.usage.sessions.totalHours} h`} hint="All students, this period" />
            </StatGrid>

            <div className="grid gap-4 xl:grid-cols-2">
              <ChartCard title="Most used sections (total minutes)" empty={data.usage.sections.length === 0 && appEventsMsg}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.usage.sections} layout="vertical" margin={{ top: 0, right: 16, bottom: 0, left: 8 }}>
                    <CartesianGrid stroke={GRID} horizontal={false} />
                    <XAxis type="number" tick={AXIS_TICK} axisLine={false} tickLine={false} />
                    <YAxis type="category" dataKey="section" width={120} tick={AXIS_TICK} axisLine={false} tickLine={false} />
                    <Tooltip {...tooltipStyle} cursor={{ fill: '#f0f4ff' }} formatter={(v) => [`${v} min`, 'Time spent']} />
                    <Bar dataKey="totalMinutes" name="Minutes" fill={SERIES_1} radius={[0, 4, 4, 0]} maxBarSize={22} />
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>

              <ChartCard title="Average session length by day" empty={data.usage.sessionSeries.length === 0 && appEventsMsg}>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={data.usage.sessionSeries} margin={{ top: 8, right: 12, bottom: 0, left: -8 }}>
                    <CartesianGrid stroke={GRID} vertical={false} />
                    <XAxis dataKey="day" tickFormatter={fmtDay} tick={AXIS_TICK} axisLine={false} tickLine={false} minTickGap={24} />
                    <YAxis tickFormatter={(v) => fmtDuration(Number(v))} tick={AXIS_TICK} axisLine={false} tickLine={false} />
                    <Tooltip
                      {...tooltipStyle}
                      labelFormatter={(d) => fmtDay(String(d))}
                      formatter={(_v, _n, item: any) => [
                        `${fmtDuration(item.payload.avgSeconds)} · ${item.payload.sessions} sessions`,
                        'Average session',
                      ]}
                    />
                    <Line type="monotone" dataKey="avgSeconds" name="Average session" stroke={SERIES_1} strokeWidth={2} dot={{ r: 3 }} activeDot={{ r: 4, strokeWidth: 2, stroke: '#fff' }} />
                  </LineChart>
                </ResponsiveContainer>
              </ChartCard>
            </div>

            <DataTable
              empty={appEventsMsg}
              columns={[{ label: 'Section' }, { label: 'Visits', align: 'right' }, { label: 'Students', align: 'right' }, { label: 'Total time', align: 'right' }, { label: 'Avg per visit', align: 'right' }]}
              rows={data.usage.sections.map((s) => [
                <span key="s" className="font-medium">{s.section}</span>,
                fmt(s.visits),
                fmt(s.users),
                fmtDuration(s.totalMinutes * 60),
                fmtDuration(s.avgSecondsPerVisit),
              ])}
            />
          </Panel>
          )}

          {/* 4. Materials */}
          {tab === 'materials' && (
          <Panel
            title="Materials viewed & downloaded"
            subtitle="A view counts only when the document actually loaded on the student's phone. Previews are the free first pages of locked papers. Downloads are opens in the phone's PDF reader or browser."
          >
            <StatGrid>
              <Stat label="Successful views" value={fmt(data.materials.views)} hint={`${fmt(data.materials.viewers)} students · ${fmt(data.materials.allTime.views)} all time`} />
              <Stat label="Downloads" value={fmt(data.materials.downloads)} hint={`${fmt(data.materials.downloaders)} students · ${fmt(data.materials.allTime.downloads)} all time`} />
              <Stat label="Previews (locked papers)" value={fmt(data.materials.previews)} hint={`${fmt(data.materials.allTime.previews)} all time`} />
              <Stat
                label="Failed to load"
                value={fmt(data.materials.failedViews)}
                hint={`${share(data.materials.failedViews, data.materials.failedViews + data.materials.views + data.materials.previews)} of open attempts`}
              />
            </StatGrid>

            <ChartCard title="Views and downloads per day" empty={data.materials.series.length === 0 && appEventsMsg}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.materials.series} margin={{ top: 8, right: 12, bottom: 0, left: -16 }} barGap={2}>
                  <CartesianGrid stroke={GRID} vertical={false} />
                  <XAxis dataKey="day" tickFormatter={fmtDay} tick={AXIS_TICK} axisLine={false} tickLine={false} minTickGap={16} />
                  <YAxis allowDecimals={false} tick={AXIS_TICK} axisLine={false} tickLine={false} />
                  <Tooltip {...tooltipStyle} cursor={{ fill: '#f0f4ff' }} labelFormatter={(d) => fmtDay(String(d))} />
                  <Legend iconType="square" wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="views" name="Successful views" fill={SERIES_1} radius={[4, 4, 0, 0]} maxBarSize={20} />
                  <Bar dataKey="downloads" name="Downloads" fill={SERIES_2} radius={[4, 4, 0, 0]} maxBarSize={20} />
                </BarChart>
              </ResponsiveContainer>
            </ChartCard>

            <div className="grid gap-4 xl:grid-cols-3">
              <div className="space-y-2 xl:col-span-2">
                <p className="text-sm font-semibold text-brand-navy">Most viewed materials</p>
                <DataTable
                  empty={appEventsMsg}
                  columns={[{ label: 'Material' }, { label: 'Views', align: 'right' }, { label: 'Students', align: 'right' }, { label: 'Downloads', align: 'right' }, { label: 'Previews', align: 'right' }]}
                  rows={data.materials.top.map((m) => [
                    <div key="m">
                      <p className="font-medium">{m.title}</p>
                      <p className="text-xs text-text-muted">
                        {[typeLabel(m.contentType), m.courseCode].filter(Boolean).join(' · ')}
                      </p>
                    </div>,
                    fmt(m.views),
                    fmt(m.viewers),
                    fmt(m.downloads),
                    fmt(m.previews),
                  ])}
                />
              </div>
              <div className="space-y-2">
                <p className="text-sm font-semibold text-brand-navy">By material type</p>
                <DataTable
                  compact
                  empty={appEventsMsg}
                  columns={[{ label: 'Type' }, { label: 'Views', align: 'right' }, { label: 'Downloads', align: 'right' }]}
                  rows={data.materials.byType.map((t) => [typeLabel(t.contentType), fmt(t.views), fmt(t.downloads)])}
                />
              </div>
            </div>
          </Panel>
          )}

          {/* 5. Payments */}
          {tab === 'payments' && (
          <Panel
            title="Payments & purchases"
            subtitle="Student payments for materials through Paystack. Incomplete = a checkout was started but the payment never went through (abandoned or failed)."
          >
            <StatGrid>
              <Stat label="Revenue" value={naira(data.payments.revenue)} hint={`${naira(data.payments.allTime.revenue)} all time`} />
              <Stat label="Materials bought" value={fmt(data.payments.purchases)} hint={`${fmt(data.payments.buyers)} paying students · ${fmt(data.payments.allTime.purchases)} all time`} />
              <Stat label="Checkout completion" value={pct(data.payments.completionRate)} hint={`${fmt(data.payments.purchases)} of ${fmt(data.payments.attempts)} checkouts started`} />
              <Stat label="Incomplete checkouts" value={fmt(data.payments.incomplete)} hint={`${naira(data.payments.incompleteValue)} not collected`} />
            </StatGrid>

            <div className="grid gap-4 xl:grid-cols-3">
              <div className="xl:col-span-2">
                <ChartCard title="Revenue per day" empty={data.payments.series.length === 0 && 'No payments in this period.'}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.payments.series} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
                      <CartesianGrid stroke={GRID} vertical={false} />
                      <XAxis dataKey="day" tickFormatter={fmtDay} tick={AXIS_TICK} axisLine={false} tickLine={false} minTickGap={16} />
                      <YAxis allowDecimals={false} tickFormatter={(v) => naira(Number(v))} tick={AXIS_TICK} axisLine={false} tickLine={false} />
                      <Tooltip
                        {...tooltipStyle}
                        cursor={{ fill: '#f0f4ff' }}
                        labelFormatter={(d) => fmtDay(String(d))}
                        formatter={(_v, _n, item: any) => [
                          `${naira(item.payload.revenue)} · ${item.payload.purchases} bought · ${item.payload.incomplete} incomplete`,
                          'Revenue',
                        ]}
                      />
                      <Bar dataKey="revenue" name="Revenue" fill={SERIES_1} radius={[4, 4, 0, 0]} maxBarSize={28} />
                    </BarChart>
                  </ResponsiveContainer>
                </ChartCard>
              </div>
              <div className="space-y-4">
                <div className="space-y-2">
                  <p className="text-sm font-semibold text-brand-navy">By material type</p>
                  <DataTable
                    compact
                    empty="No payments in this period."
                    columns={[{ label: 'Type' }, { label: 'Bought', align: 'right' }, { label: 'Revenue', align: 'right' }]}
                    rows={data.payments.byType.map((t) => [typeLabel(t.contentType), fmt(t.purchases), naira(t.revenue)])}
                  />
                </div>
                <div className="space-y-2">
                  <p className="text-sm font-semibold text-brand-navy">By department</p>
                  <DataTable
                    compact
                    empty="No purchases in this period."
                    columns={[{ label: 'Department' }, { label: 'Buyers', align: 'right' }, { label: 'Revenue', align: 'right' }]}
                    rows={data.payments.byDepartment.map((d) => [d.department, fmt(d.buyers), naira(d.revenue)])}
                  />
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-sm font-semibold text-brand-navy">Materials bought</p>
              <DataTable
                empty="No payments in this period."
                columns={[
                  { label: 'Material' },
                  { label: 'Price', align: 'right' },
                  { label: 'Bought', align: 'right' },
                  { label: 'Students', align: 'right' },
                  { label: 'Revenue', align: 'right' },
                  { label: 'Incomplete', align: 'right' },
                ]}
                rows={data.payments.top.map((m) => [
                  <div key="m">
                    <p className={`font-medium ${m.deleted ? 'text-text-muted' : ''}`}>{m.title}</p>
                    <p className="text-xs text-text-muted">
                      {[typeLabel(m.contentType), m.courseCode, m.deleted ? 'removed from library' : null].filter(Boolean).join(' · ')}
                    </p>
                  </div>,
                  naira(m.price),
                  fmt(m.purchases),
                  fmt(m.buyers),
                  naira(m.revenue),
                  fmt(m.incomplete),
                ])}
              />
            </div>

            <div className="space-y-2">
              <p className="text-sm font-semibold text-brand-navy">Recent payments</p>
              <div className="max-h-[420px] overflow-y-auto">
                <DataTable
                  empty="No payments in this period."
                  columns={[{ label: 'Date' }, { label: 'Student' }, { label: 'Material' }, { label: 'Amount', align: 'right' }, { label: 'Status' }]}
                  rows={data.payments.recent.map((r) => [
                    fmtDateTime(r.createdAt),
                    r.student,
                    r.title,
                    naira(r.amount),
                    <span
                      key="s"
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        r.status === 'success' ? 'bg-status-optimal-bg text-[#15803d]' : 'bg-status-growing-bg text-[#b45309]'
                      }`}
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${r.status === 'success' ? 'bg-status-optimal' : 'bg-status-growing'}`} />
                      {r.status === 'success' ? 'Paid' : 'Incomplete'}
                    </span>,
                  ])}
                />
              </div>
            </div>
          </Panel>
          )}
        </>
      )}

      {!data && loading && (
        <div className="rounded-[28px] border border-[#ebeefd] bg-white px-6 py-16 text-center text-sm text-text-muted">
          Loading analytics…
        </div>
      )}
    </div>
  );
}
