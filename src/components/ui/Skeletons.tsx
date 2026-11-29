export function ProductGridSkeleton({
  sections = 2,
  cardsPerSection = 4,
}: {
  sections?: number;
  cardsPerSection?: number;
}) {
  return (
    <div className="space-y-14" role="status" aria-label="Loading pastry selection">
      <span className="sr-only">Loading menu items...</span>
      {Array.from({ length: sections }).map((_, sectionIdx) => (
        <div key={sectionIdx} className="space-y-6">
          <div className="border-b border-espresso/10 pb-3">
            <div className="h-8 w-44 animate-pulse bg-ivory-deep" />
          </div>
          <div className="grid grid-cols-2 gap-x-3.5 gap-y-8 sm:gap-x-5 sm:gap-y-10 md:grid-cols-3 lg:grid-cols-4">
            {Array.from({ length: cardsPerSection }).map((__, cardIdx) => (
              <div key={cardIdx} className="animate-pulse">
                <div className="aspect-[3/4] w-full bg-ivory-deep" />
                <div className="mt-3.5 space-y-2">
                  <div className="h-3 w-1/3 bg-ivory-deep/80" />
                  <div className="h-5 w-3/4 bg-ivory-deep" />
                  <div className="h-4 w-1/2 bg-ivory-deep/80" />
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export function ProductDetailSkeleton() {
  return (
    <div
      className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:gap-14"
      role="status"
      aria-label="Loading creation details"
    >
      <span className="sr-only">Loading product details...</span>
      <div className="lg:col-span-7">
        <div className="aspect-[4/3] w-full animate-pulse bg-ivory-deep" />
        <div className="mt-3 flex gap-3">
          <div className="aspect-[4/3] w-24 animate-pulse bg-ivory-deep/80" />
          <div className="aspect-[4/3] w-24 animate-pulse bg-ivory-deep/80" />
        </div>
      </div>
      <div className="space-y-5 lg:col-span-5">
        <div className="h-3.5 w-36 animate-pulse bg-ivory-deep" />
        <div className="h-10 w-4/5 animate-pulse bg-ivory-deep" />
        <div className="h-7 w-32 animate-pulse bg-ivory-deep" />
        <div className="space-y-2 pt-2">
          <div className="h-4 w-full animate-pulse bg-ivory-deep/80" />
          <div className="h-4 w-5/6 animate-pulse bg-ivory-deep/80" />
          <div className="h-4 w-2/3 animate-pulse bg-ivory-deep/80" />
        </div>
        <div className="border-t border-espresso/10 pt-6">
          <div className="h-12 w-full animate-pulse bg-ivory-deep" />
        </div>
      </div>
    </div>
  );
}

export function OrderTrackingSkeleton() {
  return (
    <div className="mt-8 space-y-6" role="status" aria-label="Loading order tracking">
      <span className="sr-only">Checking order status...</span>
      <div className="border border-espresso/12 bg-white p-6 sm:p-8">
        <div className="flex flex-wrap justify-between gap-4 border-b border-espresso/10 pb-5">
          <div className="space-y-2">
            <div className="h-3.5 w-32 animate-pulse bg-ivory-deep" />
            <div className="h-7 w-52 animate-pulse bg-ivory-deep" />
          </div>
          <div className="space-y-2 text-right">
            <div className="ml-auto h-3.5 w-36 animate-pulse bg-ivory-deep" />
            <div className="ml-auto h-4 w-28 animate-pulse bg-ivory-deep" />
          </div>
        </div>
        <div className="mt-4 space-y-3">
          <div className="h-5 w-full animate-pulse bg-ivory-deep/75" />
          <div className="h-5 w-4/5 animate-pulse bg-ivory-deep/75" />
        </div>
      </div>
      <div className="border border-espresso/12 bg-white p-6 sm:p-8">
        <div className="h-5 w-44 animate-pulse bg-ivory-deep" />
        <div className="mt-6 space-y-5">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="flex items-start gap-4">
              <div className="h-5 w-5 shrink-0 animate-pulse bg-ivory-deep" />
              <div className="flex-1 space-y-1.5">
                <div className="h-4 w-40 animate-pulse bg-ivory-deep" />
                <div className="h-3 w-56 animate-pulse bg-ivory-deep/70" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function AccountOrdersSkeleton() {
  return (
    <div className="mt-6 divide-y divide-espresso/10" role="status" aria-label="Loading order history">
      <span className="sr-only">Loading order history...</span>
      {Array.from({ length: 3 }).map((_, idx) => (
        <div key={idx} className="flex items-center justify-between gap-4 py-4">
          <div className="space-y-2">
            <div className="h-4 w-32 animate-pulse bg-ivory-deep" />
            <div className="h-3 w-48 animate-pulse bg-ivory-deep/75" />
          </div>
          <div className="space-y-2 text-right">
            <div className="ml-auto h-4 w-20 animate-pulse bg-ivory-deep" />
            <div className="ml-auto h-3 w-28 animate-pulse bg-ivory-deep/75" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function StatCardsSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div
      className={`grid grid-cols-1 gap-4 sm:grid-cols-2 ${
        count === 5 ? 'lg:grid-cols-5' : count === 3 ? 'lg:grid-cols-3' : 'lg:grid-cols-4'
      }`}
    >
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="border border-espresso/12 bg-white p-5">
          <div className="h-3 w-28 animate-pulse bg-ivory-deep" />
          <div className="mt-3 h-8 w-36 animate-pulse bg-ivory-deep" />
          <div className="mt-2 h-3 w-40 animate-pulse bg-ivory-deep/75" />
        </div>
      ))}
    </div>
  );
}

export function TableSkeleton({
  rows = 6,
  columns = 5,
}: {
  rows?: number;
  columns?: number;
}) {
  return (
    <div
      className="border border-espresso/12 bg-white"
      role="status"
      aria-label="Loading table records"
    >
      <span className="sr-only">Loading records...</span>
      <div className="border-b border-espresso/12 bg-ivory/60 px-4 py-3">
        <div className="grid gap-4" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
          {Array.from({ length: columns }).map((_, idx) => (
            <div key={idx} className="h-3 w-3/4 animate-pulse bg-ivory-deep" />
          ))}
        </div>
      </div>
      <div className="divide-y divide-espresso/8">
        {Array.from({ length: rows }).map((_, rowIdx) => (
          <div
            key={rowIdx}
            className="grid items-center gap-4 px-4 py-3.5"
            style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
          >
            {Array.from({ length: columns }).map((__, colIdx) => (
              <div
                key={colIdx}
                className={`h-4 animate-pulse bg-ivory-deep/80 ${
                  colIdx === 0 ? 'w-4/5' : colIdx === columns - 1 ? 'ml-auto w-16' : 'w-2/3'
                }`}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function DashboardOverviewSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-label="Loading dashboard overview">
      <span className="sr-only">Loading dashboard metrics...</span>
      <div className="flex flex-wrap items-center justify-between gap-4 border border-espresso/12 bg-white px-5 py-3.5">
        <div className="h-4 w-72 animate-pulse bg-ivory-deep" />
        <div className="flex gap-3">
          <div className="h-9 w-48 animate-pulse bg-ivory-deep" />
          <div className="h-9 w-24 animate-pulse bg-ivory-deep" />
        </div>
      </div>

      <StatCardsSkeleton count={4} />
      <StatCardsSkeleton count={5} />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {Array.from({ length: 2 }).map((_, idx) => (
          <div key={idx} className="border border-espresso/12 bg-white p-6">
            <div className="mb-4 flex items-center justify-between">
              <div className="h-5 w-40 animate-pulse bg-ivory-deep" />
              <div className="h-3 w-20 animate-pulse bg-ivory-deep/75" />
            </div>
            <div className="h-56 w-full animate-pulse bg-ivory-deep/65" />
          </div>
        ))}
      </div>

      <TableSkeleton rows={5} columns={5} />
    </div>
  );
}

export function ReportSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-label="Generating report">
      <span className="sr-only">Loading report data...</span>
      <StatCardsSkeleton count={5} />
      <TableSkeleton rows={5} columns={6} />
    </div>
  );
}
