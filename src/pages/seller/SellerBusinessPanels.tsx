import React from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Package,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatPrice } from '../../data/catalog';
import { exportToCsv } from '../../lib/adminPermissions';
import { getOrderStatusLabel } from '../../lib/orderTracking';
import { CurrencyCode, PayoutRequest, Product, SellerOrder } from '../../types/marketplace';
import { safeArray } from '../../lib/safeArrays';
import {
  AccountHealthMetrics,
  DATE_FILTER_OPTIONS,
  DateFilterPreset,
  SalesChartPoint,
  SellerTab,
  TopSellingProductEntry,
} from './sellerUtils';

interface BusinessPanelsProps {
  mode: 'analytics' | 'reports' | 'health';
  currency: CurrencyCode;
  dateFilter: DateFilterPreset;
  onChangeDateFilter: (next: DateFilterPreset) => void;
  dateRangeLabel: string;
  filteredOrders: SellerOrder[];
  allOrders: SellerOrder[];
  products: Product[];
  payouts: PayoutRequest[];
  salesSeries: SalesChartPoint[];
  topSellingProducts: TopSellingProductEntry[];
  accountHealth: AccountHealthMetrics;
  showToast: (text: string, type?: 'success' | 'info' | 'error') => void;
  onNavigateTab: (tab: SellerTab) => void;
}

export const SellerBusinessPanels: React.FC<BusinessPanelsProps> = ({
  mode,
  currency,
  dateFilter,
  onChangeDateFilter,
  dateRangeLabel,
  filteredOrders,
  allOrders,
  products,
  payouts,
  salesSeries,
  topSellingProducts,
  accountHealth,
  showToast,
  onNavigateTab,
}) => {
  const safeFilteredOrders = safeArray(filteredOrders);
  const safeAllOrders = safeArray(allOrders);
  const safeProducts = safeArray(products);
  const safePayouts = safeArray(payouts);
  const safeSalesSeries = safeArray(salesSeries);
  const safeTopSelling = safeArray(topSellingProducts);

  const validOrders = safeFilteredOrders.filter(
    (o) => o.fulfillmentStatus !== 'cancelled' && o.fulfillmentStatus !== 'refunded',
  );
  const grossSales = validOrders.reduce((s, o) => s + (Number(o.subtotal) || 0), 0);
  const commissionTotal = validOrders.reduce((s, o) => s + (Number(o.commissionAmount) || 0), 0);
  const netRevenue = validOrders.reduce((s, o) => s + (Number(o.sellerNetAmount) || 0), 0);
  const avgOrderVal = validOrders.length > 0 ? grossSales / validOrders.length : 0;
  const unitsSold = validOrders.reduce(
    (s, o) => s + (safeArray(o.items).reduce((acc, i) => acc + (i.quantity || 1), 0) || 1),
    0,
  );

  if (mode === 'analytics') {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <h1 className="font-display font-extrabold text-xl text-[#17233B]">
              Sales &amp; Earnings
            </h1>
            <p className="text-xs text-[#758197] mt-0.5">
              Gross sales, net earnings, commission, order volume, and top products for {dateRangeLabel}.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {DATE_FILTER_OPTIONS.filter((o) => o.id !== 'custom').map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeDateFilter(opt.id)}
                className={`h-8 px-3 rounded-lg text-xs font-semibold border cursor-pointer ${
                  dateFilter === opt.id
                    ? 'bg-[#0964D8] text-white border-[#0964D8]'
                    : 'bg-white text-[#758197] border-[#E5EAF2] hover:text-[#17233B]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          {[
            { label: 'Gross Sales', value: formatPrice(grossSales, currency) },
            { label: 'Net Earnings', value: formatPrice(netRevenue, currency) },
            { label: 'Platform Commission', value: formatPrice(commissionTotal, currency) },
            { label: 'Avg. Order Value', value: formatPrice(avgOrderVal, currency) },
            { label: 'Units Sold', value: String(unitsSold) },
          ].map((k) => (
            <div
              key={k.label}
              className="bg-white dark:bg-slate-900 rounded-2xl border border-[#E5EAF2] p-4"
            >
              <div className="text-xs text-[#758197]">{k.label}</div>
              <div className="font-display font-extrabold text-lg text-[#17233B] tabular-nums mt-1">
                {k.value}
              </div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-[#E5EAF2] p-5">
            <h2 className="font-display font-bold text-sm text-[#17233B] mb-4 flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-[#0964D8]" />
              Gross vs. Net Sales Trend
            </h2>
            <div className="h-60 min-w-0">
              <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={210}>
                <AreaChart data={safeSalesSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5EAF2" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#758197' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#758197' }} width={48} />
                  <Tooltip
                    formatter={(v: unknown) => formatPrice(Number(v) || 0, currency)}
                  />
                  <Area
                    type="monotone"
                    dataKey="sales"
                    name="Gross Sales"
                    stroke="#0964D8"
                    fill="#0964D8"
                    fillOpacity={0.12}
                    strokeWidth={2}
                  />
                  <Area
                    type="monotone"
                    dataKey="net"
                    name="Net Earnings"
                    stroke="#12B981"
                    fill="#12B981"
                    fillOpacity={0.1}
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-[#E5EAF2] p-5">
            <h2 className="font-display font-bold text-sm text-[#17233B] mb-4 flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-[#0964D8]" />
              Order Count Distribution
            </h2>
            <div className="h-60 min-w-0">
              <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={210}>
                <BarChart data={safeSalesSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5EAF2" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#758197' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#758197' }} width={36} />
                  <Tooltip />
                  <Bar dataKey="orders" name="Orders" fill="#0964D8" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-[#E5EAF2] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E5EAF2] flex items-center justify-between">
            <h2 className="font-display font-bold text-sm text-[#17233B]">
              Product Revenue Breakdown ({dateRangeLabel})
            </h2>
            <button
              type="button"
              onClick={() => onNavigateTab('reports')}
              className="text-xs font-semibold text-[#0964D8] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              Download Reports <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {safeTopSelling.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#758197]">
              No product sales found in this period.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-[#758197] text-left border-b border-[#E5EAF2]">
                  <tr>
                    <th className="px-4 py-2.5">Product</th>
                    <th className="px-4 py-2.5 text-right">Units Sold</th>
                    <th className="px-4 py-2.5 text-right">Gross Revenue</th>
                    <th className="px-4 py-2.5 text-right">Current Stock</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5EAF2]">
                  {safeTopSelling.map((tp) => (
                    <tr key={tp.productId}>
                      <td className="px-4 py-2.5 font-semibold text-[#17233B]">{tp.title}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{tp.unitsSold}</td>
                      <td className="px-4 py-2.5 text-right font-bold text-emerald-600 tabular-nums">
                        {formatPrice(tp.revenue, currency)}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-[#758197]">
                        {tp.stock}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (mode === 'reports') {
    const todayIso = new Date().toISOString().slice(0, 10);
    const reportCards = [
      {
        title: 'Orders & Commission Ledger CSV',
        desc: `Export all ${safeAllOrders.length} seller sub-orders with buyer city, commission deduction, net earning, courier, and tracking status.`,
        countLabel: `${safeAllOrders.length} records`,
        onDownload: () => {
          if (safeAllOrders.length === 0) {
            showToast('No orders to export yet.', 'info');
            return;
          }
          exportToCsv(`abbasihub-orders-report-${todayIso}.csv`, [
            ['SubOrder ID', 'Order ID', 'Buyer', 'City', 'Items', 'Subtotal', 'Commission', 'Net Earning', 'Status', 'Courier', 'Tracking #', 'Created At'],
            ...safeAllOrders.map((o) => [
              o.id,
              o.orderId,
              o.buyerName,
              o.city,
              safeArray(o.items).map((i) => `${i.title} x${i.quantity}`).join(' | ') || '',
              o.subtotal,
              o.commissionAmount,
              o.sellerNetAmount,
              getOrderStatusLabel(o.fulfillmentStatus),
              o.courierName || '',
              o.trackingNumber || '',
              o.createdAt,
            ]),
          ]);
          showToast('Orders & Commission report downloaded.', 'success');
        },
      },
      {
        title: 'Catalog & Stock Valuation CSV',
        desc: `Export all ${safeProducts.length} product listings with SKU, price, stock levels, shipping fee, and listing visibility status.`,
        countLabel: `${safeProducts.length} listings`,
        onDownload: () => {
          if (safeProducts.length === 0) {
            showToast('No products to export yet.', 'info');
            return;
          }
          exportToCsv(`abbasihub-inventory-report-${todayIso}.csv`, [
            ['ID', 'SKU', 'Title', 'Category', 'Brand', 'Price', 'Previous Price', 'Stock', 'Inventory Value', 'Status'],
            ...safeProducts.map((p) => [
              p.id,
              p.sku,
              p.title,
              p.categoryName,
              p.brand,
              p.price,
              p.previousPrice ?? '',
              p.stock,
              (Number(p.price) || 0) * (Number(p.stock) || 0),
              p.status,
            ]),
          ]);
          showToast('Inventory report downloaded.', 'success');
        },
      },
      {
        title: 'Payouts & Withdrawals Statement CSV',
        desc: `Export all ${safePayouts.length} payout requests including bank/wallet channel, amount, status, and admin payment reference.`,
        countLabel: `${safePayouts.length} payouts`,
        onDownload: () => {
          if (safePayouts.length === 0) {
            showToast('No payout requests to export yet.', 'info');
            return;
          }
          exportToCsv(`abbasihub-payouts-report-${todayIso}.csv`, [
            ['Payout ID', 'Method / Bank', 'Account Title', 'Account / IBAN', 'Amount', 'Status', 'Paid Via', 'Created At'],
            ...safePayouts.map((po) => [
              po.id,
              po.bankName,
              po.accountTitle,
              po.ibanOrAccount,
              po.amount,
              po.status,
              po.paidVia || '',
              po.createdAt,
            ]),
          ]);
          showToast('Payout statement downloaded.', 'success');
        },
      },
    ];

    return (
      <div className="space-y-4">
        <div>
          <h1 className="font-display font-extrabold text-xl text-[#17233B]">
            Business Reports
          </h1>
          <p className="text-xs text-[#758197] mt-0.5">
            Download spreadsheet-ready reports generated directly from your live store records.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {reportCards.map((rc) => (
            <div
              key={rc.title}
              className="bg-white dark:bg-slate-900 rounded-2xl border border-[#E5EAF2] p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#0964D8] flex items-center justify-center">
                    <FileSpreadsheet className="w-5 h-5" />
                  </div>
                  <span className="text-xs font-semibold text-[#758197] tabular-nums">
                    {rc.countLabel}
                  </span>
                </div>
                <h2 className="font-display font-bold text-sm text-[#17233B]">{rc.title}</h2>
                <p className="text-xs text-[#758197] leading-relaxed">{rc.desc}</p>
              </div>
              <button
                type="button"
                onClick={rc.onDownload}
                className="h-10 px-4 rounded-xl bg-[#0964D8] hover:bg-[#0756BE] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                Export CSV
              </button>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // Account Health Detailed View
  const rules = [
    {
      label: 'Order Completion Rate',
      current: `${accountHealth.orderCompletionRate}%`,
      target: '>= 95%',
      ok: accountHealth.orderCompletionRate >= 95,
      detail: `${accountHealth.completedOrdersCount} of ${accountHealth.totalOrdersEvaluated} orders fulfilled without cancellation.`,
    },
    {
      label: 'Cancellation Rate',
      current: `${accountHealth.cancellationRate}%`,
      target: '<= 3%',
      ok: accountHealth.cancellationRate <= 3,
      detail: `${accountHealth.cancelledOrdersCount} cancelled or refunded sub-orders across store history.`,
    },
    {
      label: 'Late Shipment Rate (>48h unshipped)',
      current: `${accountHealth.lateShipmentRate}%`,
      target: '<= 2%',
      ok: accountHealth.lateShipmentRate <= 2,
      detail: `${accountHealth.overdueOrdersCount} pending/packed orders older than 48 hours awaiting dispatch.`,
    },
    {
      label: 'Customer Rating',
      current: accountHealth.customerRating > 0 ? `${accountHealth.customerRating}/5` : 'No reviews',
      target: '>= 4.0 / 5',
      ok: accountHealth.reviewCount === 0 || accountHealth.customerRating >= 4.0,
      detail: `${accountHealth.reviewCount} verified buyer review${accountHealth.reviewCount === 1 ? '' : 's'} recorded.`,
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="font-display font-extrabold text-xl text-[#17233B]">
            Account Health Breakdown
          </h1>
          <p className="text-xs text-[#758197] mt-0.5">
            Live SLA compliance calculated from your fulfillment, cancellation, dispatch speed, and buyer ratings.
          </p>
        </div>
        <span
          className={`px-3 py-1 rounded-full text-xs font-bold border ${
            accountHealth.statusTone === 'emerald'
              ? 'bg-emerald-50 text-[#12B981] border-emerald-200'
              : accountHealth.statusTone === 'amber'
                ? 'bg-amber-50 text-[#F59E0B] border-amber-200'
                : 'bg-red-50 text-[#EF4444] border-red-200'
          }`}
        >
          {accountHealth.statusLabel} · {accountHealth.score}/100
        </span>
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-[#E5EAF2] p-5 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-[#12B981] flex items-center justify-center">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <div className="text-xs text-[#758197]">Overall Account Health Score</div>
              <div className="font-display font-extrabold text-3xl text-[#17233B] tabular-nums">
                {accountHealth.score} <span className="text-base font-bold text-[#758197]">/ 100</span>
              </div>
            </div>
          </div>
          {accountHealth.overdueOrdersCount > 0 && (
            <button
              type="button"
              onClick={() => onNavigateTab('shipping')}
              className="h-9 px-4 rounded-xl bg-[#0964D8] text-white text-xs font-semibold cursor-pointer"
            >
              Ship Overdue Orders ({accountHealth.overdueOrdersCount})
            </button>
          )}
        </div>

        <div className="w-full h-3 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
          <div
            className={`h-full rounded-full ${
              accountHealth.statusTone === 'emerald'
                ? 'bg-[#12B981]'
                : accountHealth.statusTone === 'amber'
                  ? 'bg-[#F59E0B]'
                  : 'bg-[#EF4444]'
            }`}
            style={{ width: `${accountHealth.score}%` }}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {rules.map((r) => (
          <div
            key={r.label}
            className="bg-white dark:bg-slate-900 rounded-2xl border border-[#E5EAF2] p-5 space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-sm font-bold text-[#17233B]">{r.label}</div>
              <span
                className={`inline-flex items-center gap-1 text-xs font-bold ${
                  r.ok ? 'text-[#12B981]' : 'text-[#EF4444]'
                }`}
              >
                {r.ok ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
                {r.ok ? 'On Target' : 'Action Needed'}
              </span>
            </div>
            <div className="flex items-baseline gap-2">
              <span className="font-display font-extrabold text-2xl text-[#17233B] tabular-nums">
                {r.current}
              </span>
              <span className="text-xs text-[#758197]">Target: {r.target}</span>
            </div>
            <p className="text-xs text-[#758197]">{r.detail}</p>
          </div>
        ))}
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-[#E5EAF2] p-4 flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-2.5 text-xs text-[#758197]">
          <Package className="w-4 h-4 text-[#0964D8]" />
          <span>Keep stock counts accurate and dispatch confirmed orders within 48 hours to stay above 85/100.</span>
        </div>
        <button
          type="button"
          onClick={() => onNavigateTab('orders')}
          className="text-xs font-semibold text-[#0964D8] hover:underline cursor-pointer"
        >
          Manage Fulfillment →
        </button>
      </div>
    </div>
  );
};
