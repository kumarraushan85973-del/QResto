import { CheckCircle2, ChefHat, Clock, PackageCheck, Utensils, XCircle } from 'lucide-react';
import type { DishAvailability, OrderStatus } from '../types';

export function AvailabilityBadge({
  availability,
  stockQuantity,
}: {
  availability: DishAvailability;
  stockQuantity?: number;
}) {
  if (availability === 'AVAILABLE') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200">
        <span className="h-2 w-2 rounded-full bg-emerald-500" />
        Available
      </span>
    );
  }
  if (availability === 'LIMITED_STOCK') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-700 ring-1 ring-amber-200">
        <span className="h-2 w-2 rounded-full bg-amber-500 animate-pulse" />
        Limited Stock{stockQuantity !== undefined ? ` (${stockQuantity} left)` : ''}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700 ring-1 ring-rose-200">
      <span className="h-2 w-2 rounded-full bg-rose-500" />
      Unavailable
    </span>
  );
}

const STATUS_META: Record<
  OrderStatus,
  { label: string; color: string; icon: React.ComponentType<{ className?: string }> }
> = {
  ORDER_PLACED: {
    label: 'Order Placed',
    color: 'bg-sky-50 text-sky-700 ring-sky-200',
    icon: Clock,
  },
  ACCEPTED: {
    label: 'Accepted',
    color: 'bg-indigo-50 text-indigo-700 ring-indigo-200',
    icon: CheckCircle2,
  },
  PREPARING: {
    label: 'Preparing',
    color: 'bg-amber-50 text-amber-700 ring-amber-200',
    icon: ChefHat,
  },
  READY_TO_SERVE: {
    label: 'Ready to Serve',
    color: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
    icon: PackageCheck,
  },
  SERVED: {
    label: 'Served',
    color: 'bg-slate-100 text-slate-700 ring-slate-200',
    icon: Utensils,
  },
  CANCELLED: {
    label: 'Cancelled',
    color: 'bg-rose-50 text-rose-700 ring-rose-200',
    icon: XCircle,
  },
};

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  const meta = STATUS_META[status] || STATUS_META.ORDER_PLACED;
  const Icon = meta.icon;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${meta.color}`}
    >
      <Icon className="h-3.5 w-3.5" />
      {meta.label}
    </span>
  );
}

const TIMELINE_STEPS: OrderStatus[] = [
  'ORDER_PLACED',
  'ACCEPTED',
  'PREPARING',
  'READY_TO_SERVE',
  'SERVED',
];

export function OrderProgressTimeline({ status }: { status: OrderStatus }) {
  if (status === 'CANCELLED') {
    return (
      <div className="rounded-xl bg-rose-50 p-3 text-sm font-medium text-rose-700 ring-1 ring-rose-200 flex items-center gap-2">
        <XCircle className="h-4 w-4 shrink-0" />
        This order was cancelled. Please contact staff if you need help.
      </div>
    );
  }

  const activeIdx = TIMELINE_STEPS.indexOf(status);

  return (
    <div className="grid grid-cols-5 gap-1.5 pt-2">
      {TIMELINE_STEPS.map((step, idx) => {
        const meta = STATUS_META[step];
        const reached = idx <= activeIdx;
        const current = idx === activeIdx;
        return (
          <div key={step} className="flex flex-col items-center text-center">
            <div
              className={`h-2 w-full rounded-full transition-colors ${
                reached ? 'bg-orange-500' : 'bg-slate-200'
              } ${current ? 'animate-pulse' : ''}`}
            />
            <span
              className={`mt-1.5 text-[10px] sm:text-xs font-medium leading-tight ${
                reached ? 'text-slate-900' : 'text-slate-400'
              }`}
            >
              {meta.label}
            </span>
          </div>
        );
      })}
    </div>
  );
}
