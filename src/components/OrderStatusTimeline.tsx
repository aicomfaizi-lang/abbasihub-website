import React from 'react';
import { Check, PackageCheck, RotateCcw, Truck, XCircle } from 'lucide-react';
import {
  getOrderStageIndex,
  getOrderStatusLabel,
  getOrderTimelineSteps,
} from '../lib/orderTracking';

interface OrderStatusTimelineProps {
  status: string;
  courierName?: string;
  trackingNumber?: string;
  easyReturn?: boolean;
  compact?: boolean;
}

export const OrderStatusTimeline: React.FC<OrderStatusTimelineProps> = ({
  status,
  courierName,
  trackingNumber,
  easyReturn = true,
  compact = false,
}) => {
  const steps = getOrderTimelineSteps(status);
  const activeIndex = getOrderStageIndex(status, steps);
  const isCancelled = status === 'cancelled';
  const isRefund = status === 'refund_requested' || status === 'refunded' || status === 'return_requested';
  const gridColsClass = steps.length === 6 ? 'grid-cols-6' : 'grid-cols-5';
  const minWidthClass =
    steps.length === 6
      ? compact ? 'min-w-[460px]' : 'min-w-[520px]'
      : compact ? 'min-w-[380px]' : 'min-w-[430px]';

  return (
    <div className="space-y-3">
      {(isCancelled || isRefund) && (
        <div
          className={`flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-xs font-semibold border ${
            isCancelled
              ? 'bg-red-50 border-red-200 text-red-700'
              : 'bg-amber-50 border-amber-200 text-amber-800'
          }`}
        >
          <span className="flex items-center gap-1.5">
            {isCancelled ? <XCircle className="w-4 h-4 shrink-0" /> : <RotateCcw className="w-4 h-4 shrink-0" />}
            Status: {getOrderStatusLabel(status)}
          </span>
          {trackingNumber && (
            <span className="font-mono text-[11px] opacity-90">
              {courierName ? `${courierName} · ` : ''}{trackingNumber}
            </span>
          )}
        </div>
      )}

      {!isCancelled && (
        <div className="w-full overflow-x-auto pb-1">
          <div className={`grid ${gridColsClass} gap-1 ${minWidthClass}`}>
            {steps.map((step, idx) => {
              const reached = activeIndex >= idx;
              const isCurrent = activeIndex === idx;
              return (
                <div key={step.key} className="relative flex flex-col items-center text-center">
                  {/* Connector line behind step dot */}
                  {idx > 0 && (
                    <div
                      className={`absolute top-3.5 -left-1/2 w-full h-0.5 ${
                        activeIndex >= idx ? 'bg-[#0B5ED7]' : 'bg-slate-200'
                      }`}
                    />
                  )}
                  <div
                    className={`relative z-10 w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-bold border transition-colors ${
                      reached
                        ? 'bg-[#0B5ED7] border-[#0B5ED7] text-white'
                        : 'bg-white border-slate-300 text-slate-400'
                    } ${isCurrent ? 'ring-3 ring-blue-100' : ''}`}
                  >
                    {reached ? <Check className="w-3.5 h-3.5" /> : idx + 1}
                  </div>
                  <span
                    className={`mt-1.5 text-[11px] leading-tight ${
                      isCurrent
                        ? 'font-bold text-[#0B5ED7]'
                        : reached
                        ? 'font-semibold text-slate-800'
                        : 'text-slate-400'
                    }`}
                  >
                    {step.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {(trackingNumber || courierName || easyReturn) && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 pt-1">
          <div className="flex items-center gap-3 flex-wrap">
            {trackingNumber && (
              <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                <Truck className="w-3.5 h-3.5 text-[#0B5ED7]" />
                {courierName || 'Courier'}: <strong className="font-mono">{trackingNumber}</strong>
              </span>
            )}
            {status === 'delivered' && (
              <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                <PackageCheck className="w-3.5 h-3.5" />
                Delivered
              </span>
            )}
          </div>
          {easyReturn && (
            <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
              <RotateCcw className="w-3 h-3" />
              7 Days Easy Return
            </span>
          )}
        </div>
      )}
    </div>
  );
};
