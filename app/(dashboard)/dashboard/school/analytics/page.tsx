'use client';

import { EngagementDashboard } from '@/components/analytics/EngagementDashboard';

// The backend always scopes a school admin's analytics to their own school.
export default function SchoolAnalyticsPage() {
  return <EngagementDashboard canChooseSchool={false} />;
}
