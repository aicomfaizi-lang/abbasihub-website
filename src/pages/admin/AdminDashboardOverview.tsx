import React, { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  CheckCircle2,
  Clock,
  DollarSign,
  Package,
  Percent,
  RefreshCw,
  RotateCcw,
  ShoppingBag,
  Store,
  TrendingUp,
  Users,
  Wallet,
  XCircle,
} from 'lucide-react';
import {
  AdminMenuId,
  DisputeRecord,
  MarketplaceOrder,
  PayoutRequest,
  Product,
  SellerOrder,
  SellerRequest,
  SellerStore,
  UserProfile,
} from '../../types/marketplace';
import { formatPkr } from '../../lib/adminPermissions';
import { getSellerWalletBalance } from '../../lib/walletBalances';
import { safeArray } from '../../lib/safeArrays';
import { WebsiteControlsCard } from './SuperAdminPanels';

const CHART_COLORS = ['#0B5ED7', '#10B981', '#F59E0B', '#EF4444', '#6366F1', '#0EA5E9'];

const isApprovedDeliveredOrder = (o: MarketplaceOrder) =>
  o.orderStatus === 'delivered' &&
  (o.paymentApprovedByAdmin === true ||
    Boolean(o.paymentApprovedBy) ||
    o.paymentStatus === 'paid');

export const AdminDashboardOverview: React.FC<{
  sellers: SellerStore[];
  requests: SellerRequest[];
  customers: UserProfile[];
  products: Product[];
  orders: MarketplaceOrder[];
  sellerOrders: SellerOrder[];
  payouts: PayoutRequest[];
  disputes: DisputeRecord[];
  demoMode?: boolean;
  togglingDemoMode?: boolean;
  onToggleDemoMode?: (next: boolean) => Promise<void>;
  onGoToTab: (tab: AdminMenuId) => void;
  onRefreshAll: () => void;
  loading: boolean;
}> = ({
  sellers,
  requests,
  customers,
  products,
  orders,
  sellerOrders,
  payouts,
  disputes,
  demoMode,
  togglingDemoMode,
  onToggleDemoMode,
  onGoToTab,
  onRefreshAll,
  loading,
}) => {
  const safeSellers = safeArray(sellers);
  const safeRequests = safeArray(requests);
  const safeCustomers = safeArray(customers);
  const safeProducts = safeArray(products);
  const safeOrders = safeArray(orders);
  const safeSellerOrders = safeArray(sellerOrders);
  const safePayouts = safeArray(payouts);
  const safeDisputes = safeArray(disputes);

  const approvedDeliveredOrders = useMemo(
    () => safeOrders.filter(isApprovedDeliveredOrder),
    [safeOrders],
  );
  const approvedDeliveredOrderIds = useMemo(
    () => new Set(approvedDeliveredOrders.map((o) => o.id)),
    [approvedDeliveredOrders],
  );

  const stats = useMemo(() => {
    const pendingSellerReqs = safeRequests.filter((r) => r.status === 'pending').length;
    const approvedSellersList = safeSellers.filter((s) => s.status === 'approved');
    const approvedSellers = approvedSellersList.length;
    const approvedSellerOwnerIds = new Set(
      approvedSellersList.map((s) => s.ownerId).filter(Boolean),
    );
    const rejectedSellers =
      safeRequests.filter((r) => r.status === 'rejected').length +
      safeSellers.filter((s) => s.status === 'rejected').length;

    const totalCustomers = safeCustomers.length;
    const pendingProducts = safeProducts.filter(
      (p) => p.moderationStatus === 'pending' || p.status === 'draft',
    ).length;
    const approvedProducts = safeProducts.filter(
      (p) => p.status === 'active' && p.moderationStatus !== 'rejected' && p.moderationStatus !== 'suspended',
    ).length;
    const rejectedProducts = safeProducts.filter((p) => p.moderationStatus === 'rejected').length;

    const pendingOrders = safeOrders.filter((o) =>
      ['pending', 'placed', 'confirmed', 'packed'].includes(o.orderStatus),
    ).length;
    const completedOrders = approvedDeliveredOrders.length;
    const cancelledOrders = safeOrders.filter((o) => o.orderStatus === 'cancelled').length;

    // STRICT: Total Revenue = SUM of orders where orderStatus == 'delivered' AND payment approved by admin
    const totalRevenue = approvedDeliveredOrders.reduce(
      (s, o) => s + (Number(o.grandTotal) || 0),
      0,
    );

    // STRICT: Admin Commission = SUM of commission from ONLY approved delivered orders
    const deliveredApprovedSOs = safeSellerOrders.filter(
      (so) => so.fulfillmentStatus === 'delivered' && approvedDeliveredOrderIds.has(so.orderId),
    );
    const adminCommission = deliveredApprovedSOs.reduce(
      (s, so) => s + (Number(so.commissionAmount) || 0),
      0,
    );

    // STRICT: Seller Earnings = SUM of sellerWalletBalance from ONLY approved sellers
    const sellerEarnings = safeCustomers
      .filter(
        (u) =>
          (u.isSeller === true && u.sellerStatus === 'approved') ||
          approvedSellerOwnerIds.has(u.uid),
      )
      .reduce((s, u) => s + getSellerWalletBalance(u), 0);

    const pendingSellerPayouts = safePayouts
      .filter((p) => p.status === 'pending' || p.status === 'approved')
      .reduce((s, p) => s + (Number(p.amount) || 0), 0);

    const totalRefunds = safeOrders
      .filter((o) => o.orderStatus === 'refunded' || o.paymentStatus === 'refunded')
      .reduce((s, o) => s + (Number(o.grandTotal) || 0), 0);

    const openDisputes = safeDisputes.filter((d) =>
      ['open', 'investigating', 'escalated'].includes(d.status),
    ).length;

    return {
      totalSellers: safeSellers.length,
      pendingSellerReqs,
      approvedSellers,
      rejectedSellers,
      totalCustomers,
      totalProducts: safeProducts.length,
      pendingProducts,
      approvedProducts,
      rejectedProducts,
      totalOrders: safeOrders.length,
      pendingOrders,
      completedOrders,
      cancelledOrders,
      totalRevenue,
      adminCommission,
      sellerEarnings,
      pendingSellerPayouts,
      totalRefunds,
      openDisputes,
    };
  }, [
    approvedDeliveredOrderIds,
    approvedDeliveredOrders,
    safeCustomers,
    safeDisputes,
    safeOrders,
    safePayouts,
    safeProducts,
    safeRequests,
    safeSellerOrders,
    safeSellers,
  ]);

  // Real monthly revenue & commission strictly from approved delivered orders
  const monthlySeries = useMemo(() => {
    const map = new Map<string, { month: string; revenue: number; orders: number; commission: number }>();
    for (const o of safeOrders) {
      if (!o.createdAt) continue;
      const d = new Date(o.createdAt);
      if (Number.isNaN(d.getTime())) continue;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleDateString(undefined, { month: 'short', year: '2-digit' });
      const curr = map.get(key) || { month: label, revenue: 0, orders: 0, commission: 0 };
      if (isApprovedDeliveredOrder(o)) {
        curr.revenue += Number(o.grandTotal) || 0;
      }
      curr.orders += 1;
      map.set(key, curr);
    }
    for (const so of safeSellerOrders) {
      if (
        !so.createdAt ||
        so.fulfillmentStatus !== 'delivered' ||
        !approvedDeliveredOrderIds.has(so.orderId)
      ) {
        continue;
      }
      const d = new Date(so.createdAt);
      if (Number.isNaN(d.getTime())) continue;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleDateString(undefined, { month: 'short', year: '2-digit' });
      const curr = map.get(key) || { month: label, revenue: 0, orders: 0, commission: 0 };
      curr.commission += Number(so.commissionAmount) || 0;
      map.set(key, curr);
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-12)
      .map(([, val]) => val);
  }, [approvedDeliveredOrderIds, safeOrders, safeSellerOrders]);

  const orderStatusBreakdown = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const o of safeOrders) {
      const k = String(o.orderStatus || 'pending').replace(/_/g, ' ');
      counts[k] = (counts[k] || 0) + 1;
    }
    return Object.entries(counts).map(([name, value]) => ({ name, value }));
  }, [safeOrders]);

  const topSellingProducts = useMemo(() => {
    const map = new Map<string, { id: string; title: string; qty: number; revenue: number }>();
    for (const o of approvedDeliveredOrders) {
      for (const item of safeArray(o.items)) {
        const curr = map.get(item.productId) || {
          id: item.productId,
          title: item.title || item.productId,
          qty: 0,
          revenue: 0,
        };
        curr.qty += Number(item.quantity) || 0;
        curr.revenue += (Number(item.price) || 0) * (Number(item.quantity) || 0);
        map.set(item.productId, curr);
      }
    }
    return Array.from(map.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);
  }, [approvedDeliveredOrders]);

  const topSellers = useMemo(() => {
    const map = new Map<string, { id: string; name: string; sales: number; orders: number; commission: number }>();
    for (const so of safeSellerOrders) {
      if (so.fulfillmentStatus !== 'delivered' || !approvedDeliveredOrderIds.has(so.orderId)) {
        continue;
      }
      const curr = map.get(so.sellerId) || {
        id: so.sellerId,
        name: so.sellerName || so.sellerId,
        sales: 0,
        orders: 0,
        commission: 0,
      };
      curr.sales += Number(so.subtotal) || 0;
      curr.orders += 1;
      curr.commission += Number(so.commissionAmount) || 0;
      map.set(so.sellerId, curr);
    }
    return Array.from(map.values())
      .sort((a, b) => b.sales - a.sales)
      .slice(0, 5);
  }, [approvedDeliveredOrderIds, safeSellerOrders]);

  const recentOrders = useMemo(
    () => [...safeOrders].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')).slice(0, 5),
    [safeOrders],
  );

  const recentSellerRegs = useMemo(
    () =>
      [...safeRequests]
        .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))
        .slice(0, 5),
    [safeRequests],
  );

  const kpiCards = [
    { label: 'Total Revenue', value: formatPkr(stats.totalRevenue), icon: DollarSign, color: 'text-[#0B5ED7]', tab: 'analytics' as AdminMenuId },
    { label: 'Admin Commission', value: formatPkr(stats.adminCommission), icon: Percent, color: 'text-emerald-600', tab: 'commission-payout' as AdminMenuId },
    { label: 'Seller Earnings', value: formatPkr(stats.sellerEarnings), icon: TrendingUp, color: 'text-indigo-600', tab: 'commission-payout' as AdminMenuId },
    { label: 'Pending Seller Payouts', value: formatPkr(stats.pendingSellerPayouts), icon: Wallet, color: 'text-amber-600', tab: 'commission-payout' as AdminMenuId },
    { label: 'Total Refunds', value: formatPkr(stats.totalRefunds), icon: RotateCcw, color: 'text-rose-600', tab: 'returns' as AdminMenuId },
    { label: 'Total Orders', value: stats.totalOrders.toLocaleString(), icon: ShoppingBag, color: 'text-[#0B5ED7]', tab: 'orders' as AdminMenuId },
    { label: 'Pending Orders', value: stats.pendingOrders.toLocaleString(), icon: Clock, color: 'text-amber-600', tab: 'orders' as AdminMenuId },
    { label: 'Completed Orders', value: stats.completedOrders.toLocaleString(), icon: CheckCircle2, color: 'text-emerald-600', tab: 'orders' as AdminMenuId },
    { label: 'Cancelled Orders', value: stats.cancelledOrders.toLocaleString(), icon: XCircle, color: 'text-red-600', tab: 'orders' as AdminMenuId },
    { label: 'Total Sellers', value: stats.totalSellers.toLocaleString(), icon: Store, color: 'text-[#0B5ED7]', tab: 'sellers' as AdminMenuId },
    { label: 'Pending Seller Requests', value: stats.pendingSellerReqs.toLocaleString(), icon: Clock, color: 'text-amber-600', tab: 'seller-requests' as AdminMenuId },
    { label: 'Approved Sellers', value: stats.approvedSellers.toLocaleString(), icon: CheckCircle2, color: 'text-emerald-600', tab: 'sellers' as AdminMenuId },
    { label: 'Rejected Sellers', value: stats.rejectedSellers.toLocaleString(), icon: XCircle, color: 'text-red-600', tab: 'seller-requests' as AdminMenuId },
    { label: 'Total Customers', value: stats.totalCustomers.toLocaleString(), icon: Users, color: 'text-indigo-600', tab: 'customers' as AdminMenuId },
    { label: 'Total Products', value: stats.totalProducts.toLocaleString(), icon: Package, color: 'text-[#0B5ED7]', tab: 'products' as AdminMenuId },
    { label: 'Pending / Approved / Rejected', value: `${stats.pendingProducts} / ${stats.approvedProducts} / ${stats.rejectedProducts}`, icon: Package, color: 'text-slate-700', tab: 'moderation' as AdminMenuId },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display font-extrabold text-xl sm:text-2xl text-slate-900">
            Super Admin Dashboard
          </h1>
          <p className="text-xs text-slate-500">
            Real-time metrics computed strictly from approved delivered orders and live Firestore collections.
          </p>
        </div>
        <button
          type="button"
          onClick={onRefreshAll}
          className="h-9 px-3.5 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 hover:bg-slate-50 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh Live Data
        </button>
      </div>

      {/* Website Settings: Demo Mode Switch */}
      <WebsiteControlsCard
        demoMode={demoMode}
        togglingDemoMode={togglingDemoMode}
        onToggleDemoMode={onToggleDemoMode}
      />

      {/* Pending Approvals Alert Strip */}
      {(stats.pendingSellerReqs > 0 || stats.pendingProducts > 0 || stats.openDisputes > 0) && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <button
            type="button"
            onClick={() => onGoToTab('seller-requests')}
            className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-left hover:bg-amber-100/70 transition-colors cursor-pointer"
          >
            <div className="text-[11px] font-bold uppercase text-amber-700">Pending Approvals</div>
            <div className="font-display font-extrabold text-lg text-amber-900 mt-0.5 tabular-nums">
              {stats.pendingSellerReqs} Seller Requests
            </div>
          </button>
          <button
            type="button"
            onClick={() => onGoToTab('moderation')}
            className="rounded-xl bg-blue-50 border border-blue-200 px-4 py-3 text-left hover:bg-blue-100/70 transition-colors cursor-pointer"
          >
            <div className="text-[11px] font-bold uppercase text-[#0B5ED7]">Moderation Queue</div>
            <div className="font-display font-extrabold text-lg text-slate-900 mt-0.5 tabular-nums">
              {stats.pendingProducts} Pending Products
            </div>
          </button>
          <button
            type="button"
            onClick={() => onGoToTab('disputes')}
            className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-left hover:bg-rose-100/70 transition-colors cursor-pointer"
          >
            <div className="text-[11px] font-bold uppercase text-rose-700">Open Disputes / Returns</div>
            <div className="font-display font-extrabold text-lg text-rose-900 mt-0.5 tabular-nums">
              {stats.openDisputes} Active Cases
            </div>
          </button>
        </div>
      )}

      {/* Full KPI Grid (16 live database metrics) */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 sm:gap-3.5">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              onClick={() => onGoToTab(card.tab)}
              className="bg-white rounded-xl border border-slate-200/80 p-3 sm:p-4 text-left hover:border-[#0B5ED7]/40 hover:shadow-xs transition-all cursor-pointer min-w-0"
            >
              <div className="flex items-start justify-between gap-1.5 sm:gap-2 text-[11px] font-semibold text-slate-500 mb-1.5 sm:mb-2">
                <span className="leading-tight break-words min-w-0">{card.label}</span>
                <Icon className={`w-4 h-4 shrink-0 ${card.color}`} />
              </div>
              <div className="font-display font-extrabold text-base sm:text-xl text-slate-900 tabular-nums break-words">
                {card.value}
              </div>
            </button>
          );
        })}
      </div>

      {/* Live Charts Row */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <div className="bg-white rounded-xl border border-slate-200/80 p-5 xl:col-span-2">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2 className="font-display font-bold text-sm text-slate-900">
              Monthly Revenue &amp; Commission (PKR)
            </h2>
            <span className="text-[11px] text-slate-400">From live orders</span>
          </div>
          {monthlySeries.length === 0 ? (
            <div className="h-60 flex items-center justify-center text-xs text-slate-400">
              No order records yet. Charts populate automatically as real orders arrive.
            </div>
          ) : (
            <div className="h-60 min-w-0">
              <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={220}>
                <LineChart data={monthlySeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Line type="monotone" dataKey="revenue" name="Revenue (PKR)" stroke="#0B5ED7" strokeWidth={2.5} dot={{ r: 3 }} />
                  <Line type="monotone" dataKey="commission" name="Commission (PKR)" stroke="#10B981" strokeWidth={2} dot={{ r: 3 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="bg-white rounded-xl border border-slate-200/80 p-5">
          <h2 className="font-display font-bold text-sm text-slate-900 mb-4">Order Status Statistics</h2>
          {orderStatusBreakdown.length === 0 ? (
            <div className="h-60 flex items-center justify-center text-xs text-slate-400">
              No orders placed yet.
            </div>
          ) : (
            <div className="h-60 min-w-0">
              <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={220}>
                <PieChart>
                  <Pie
                    data={orderStatusBreakdown}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={45}
                    outerRadius={78}
                    paddingAngle={3}
                  >
                    {orderStatusBreakdown.map((entry, idx) => (
                      <Cell key={entry.name} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Monthly Orders Volume Bar Chart */}
      <div className="bg-white rounded-xl border border-slate-200/80 p-5">
        <h2 className="font-display font-bold text-sm text-slate-900 mb-4">Monthly Order Volume</h2>
        {monthlySeries.length === 0 ? (
          <div className="h-52 flex items-center justify-center text-xs text-slate-400">
            No monthly order volume recorded yet.
          </div>
        ) : (
          <div className="h-52 min-w-0">
            <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={200}>
              <BarChart data={monthlySeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="orders" name="Orders" fill="#0B5ED7" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Lists Row: Top Products, Top Sellers, Recent Orders, Recent Seller Registrations */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-xl border border-slate-200/80 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
            <h3 className="font-display font-bold text-sm text-slate-900">Top-Selling Products</h3>
            <button onClick={() => onGoToTab('products')} className="text-[11px] font-semibold text-[#0B5ED7] hover:underline cursor-pointer">
              View All
            </button>
          </div>
          {topSellingProducts.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400">No sales recorded yet.</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {topSellingProducts.map((p) => (
                <div key={p.id} className="px-4 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 truncate">{p.title}</div>
                    <div className="text-[11px] text-slate-500">{p.qty} units sold</div>
                  </div>
                  <div className="text-xs font-extrabold text-[#0B5ED7] tabular-nums shrink-0">
                    {formatPkr(p.revenue)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white rounded-xl border border-slate-200/80 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
            <h3 className="font-display font-bold text-sm text-slate-900">Top-Performing Sellers</h3>
            <button onClick={() => onGoToTab('sellers')} className="text-[11px] font-semibold text-[#0B5ED7] hover:underline cursor-pointer">
              View All
            </button>
          </div>
          {topSellers.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400">No seller orders recorded yet.</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {topSellers.map((s) => (
                <div key={s.id} className="px-4 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 truncate">{s.name}</div>
                    <div className="text-[11px] text-slate-500">
                      {s.orders} orders · Comm: {formatPkr(s.commission)}
                    </div>
                  </div>
                  <div className="text-xs font-extrabold text-emerald-700 tabular-nums shrink-0">
                    {formatPkr(s.sales)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white rounded-xl border border-slate-200/80 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
            <h3 className="font-display font-bold text-sm text-slate-900">Recent Orders</h3>
            <button onClick={() => onGoToTab('orders')} className="text-[11px] font-semibold text-[#0B5ED7] hover:underline cursor-pointer">
              Manage Orders
            </button>
          </div>
          {recentOrders.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400">No orders yet.</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {recentOrders.map((o) => (
                <div key={o.id} className="px-4 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-mono font-bold text-slate-900 truncate">{o.id}</div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {o.buyerName} · {o.orderStatus.replace(/_/g, ' ')}
                    </div>
                  </div>
                  <div className="text-xs font-extrabold text-slate-900 tabular-nums shrink-0">
                    {formatPkr(o.grandTotal)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white rounded-xl border border-slate-200/80 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
            <h3 className="font-display font-bold text-sm text-slate-900">Recent Seller Registrations</h3>
            <button onClick={() => onGoToTab('seller-requests')} className="text-[11px] font-semibold text-[#0B5ED7] hover:underline cursor-pointer">
              Review Queue
            </button>
          </div>
          {recentSellerRegs.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400">No seller applications yet.</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {recentSellerRegs.map((r) => (
                <div key={r.id} className="px-4 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 truncate">{r.store?.storeName || r.username}</div>
                    <div className="text-[11px] text-slate-500 truncate">{r.email}</div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase shrink-0 ${
                      r.status === 'approved'
                        ? 'bg-emerald-100 text-emerald-700'
                        : r.status === 'rejected'
                          ? 'bg-red-100 text-red-700'
                          : 'bg-amber-100 text-amber-700'
                    }`}
                  >
                    {r.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
