import { Skeleton } from '@/components/ui/bits';

export default function AccountLoading() {
  return <div className="space-y-5"><div role="status" className="sr-only">Loading</div><Skeleton className="mb-10 h-13 w-64" /><Skeleton className="h-40" /><Skeleton className="h-28" /><Skeleton className="h-28" /></div>;
}
