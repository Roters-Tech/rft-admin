'use client';

import { useEffect, useState } from 'react';
import { PageHeader } from '@/components/ui/PageHeader';
import { adminApiRequest } from '@/lib/apiClient';
import { CampusRepsManager } from './CampusRepsManager';
import { ClassRepsManager } from './ClassRepsManager';

type Tab = 'campus' | 'class';

export function StudentRepsManager({ canChooseSchool = false }: { canChooseSchool?: boolean }) {
  const [tab, setTab] = useState<Tab>('campus');
  const [schools, setSchools] = useState<any[]>([]);
  const [schoolId, setSchoolId] = useState('');

  useEffect(() => {
    if (!canChooseSchool) return;
    adminApiRequest('/schools/public')
      .then((data) => Array.isArray(data) && setSchools(data))
      .catch(() => {});
  }, [canChooseSchool]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Student Reps"
        subtitle="Appoint or remove the students who post updates in the app. Campus reps post to everyone's Direct Feed; class reps post to their own department and level."
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-gray-200 bg-white p-1">
          {(
            [
              ['campus', 'Campus Reps'],
              ['class', 'Class Reps'],
            ] as [Tab, string][]
          ).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`rounded-lg px-4 py-2 text-xs font-semibold transition-all ${
                tab === key ? 'bg-brand-navy text-white' : 'text-text-secondary hover:bg-surface'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {canChooseSchool && (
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
        )}
      </div>

      {tab === 'campus' ? (
        <CampusRepsManager canChooseSchool={canChooseSchool} schoolId={schoolId} />
      ) : (
        <ClassRepsManager canChooseSchool={canChooseSchool} schoolId={schoolId} />
      )}
    </div>
  );
}
