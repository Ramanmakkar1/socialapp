import { KpiSkeleton, SkeletonPage, TableSkeleton, Bone } from "./Skeleton";

export default function Loading() {
  return (
    <SkeletonPage label="Loading home">
      <Bone h={190} r={24} />
      <KpiSkeleton />
      <TableSkeleton rows={4} />
    </SkeletonPage>
  );
}
