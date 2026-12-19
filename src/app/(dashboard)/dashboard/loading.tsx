import { DashboardSkeleton } from "@/components/shared/skeletons";

/** Wraps /dashboard and every nested section; sidebar + slots stay live. */
export default function DashboardLoading() {
  return <DashboardSkeleton />;
}
