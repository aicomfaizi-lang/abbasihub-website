import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  DollarSign,
  Download,
  Eye,
  FolderTree,
  Loader2,
  Package,
  PauseCircle,
  Pencil,
  Percent,
  Plus,
  RefreshCw,
  ShoppingBag,
  SlidersHorizontal,
  Store,
  Trash2,
  TrendingUp,
  Truck,
  Users,
  Video,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import {
  Category,
  DisputeRecord,
  MarketplaceOrder,
  PayoutRequest,
  Product,
  SellerOrder,
  SellerRequest,
  SellerStore,
  SellerVerification,
} from '../../types/marketplace';
import { getEffectivePaymentStatus, getOrderPaymentStatusBadge } from '../../lib/manualPayments';
import { exportToCsv } from '../../lib/adminPermissions';
import { formatPhoneForDisplay } from '../../lib/phoneValidation';
import { safeArray } from '../../lib/safeArrays';
import {
  detectVideoPlatform,
  hasProductVideo,
  VIDEO_PLATFORM_LABELS,
} from '../../lib/productVideos';

const formatPkr = (amount: number) => `Rs ${Math.round(amount || 0).toLocaleString()}`;

const cardCls = 'bg-white rounded-xl border border-slate-200 overflow-hidden';
const thCls = 'px-4 py-3 text-left text-xs text-slate-500 font-semibold bg-slate-50 border-b border-slate-100';
const tdCls = 'px-4 py-3 text-xs text-slate-700';

// =========================================================================
// WEBSITE CONTROLS (SUPER ADMIN ONLY)
// =========================================================================
export const WebsiteControlsCard: React.FC<{
  demoMode?: boolean;
  togglingDemoMode?: boolean;
  onToggleDemoMode?: (next: boolean) => Promise<void>;
}> = ({ demoMode = false, togglingDemoMode = false, onToggleDemoMode }) => (
  <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="space-y-1">
        <div className="flex items-center gap-2 font-display font-bold text-sm text-slate-900">
          <SlidersHorizontal className="w-4 h-4 text-[#0B5ED7]" />
          <span>Demo Mode (Website Settings)</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${
              demoMode
                ? 'bg-amber-100 text-amber-800 border border-amber-200'
                : 'bg-emerald-100 text-emerald-800 border border-emerald-200'
            }`}
          >
            {demoMode
              ? 'Demo Mode ON - Showing Demo Data'
              : 'Demo Mode OFF - Showing Real Data Only'}
          </span>
        </div>
      </div>

      {onToggleDemoMode && (
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            role="switch"
            aria-checked={demoMode}
            aria-label="Toggle Demo Mode"
            disabled={togglingDemoMode}
            onClick={() => void onToggleDemoMode(!demoMode)}
            className={`h-9 px-4 rounded-xl text-xs font-extrabold inline-flex items-center gap-2.5 transition-colors cursor-pointer disabled:opacity-60 shadow-2xs ${
              demoMode
                ? 'bg-amber-500 hover:bg-amber-600 text-slate-950'
                : 'bg-slate-900 hover:bg-slate-800 text-white'
            }`}
          >
            {togglingDemoMode ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <span
                className={`w-8 h-4.5 rounded-full p-0.5 flex items-center transition-colors ${
                  demoMode ? 'bg-slate-950/25 justify-end' : 'bg-white/25 justify-start'
                }`}
              >
                <span className="w-3.5 h-3.5 rounded-full bg-white shadow-xs" />
              </span>
            )}
            <span>{demoMode ? 'ON (Click to Turn OFF)' : 'OFF (Click to Turn ON)'}</span>
          </button>
        </div>
      )}
    </div>

    <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3.5 text-xs text-slate-600 leading-relaxed space-y-1">
      {demoMode ? (
        <>
          <div className="font-bold text-amber-800">
            Demo Mode ON - Showing Demo Data alongside Real Marketplace Data
          </div>
          <p>
            Displaying 3 demo sellers (Karachi Store, Lahore Mart, Islamabad Shop), 20 demo products, and display-only demo orders together with approved real stores (like Akbar Mart). Demo data is strictly isolated in <code>demoProducts</code>, <code>demoSellers</code>, and <code>demoOrders</code> — demo orders never enter real <code>orders</code>, and no fake reviews are shown.
          </p>
        </>
      ) : (
        <>
          <div className="font-bold text-emerald-800">
            Demo Mode OFF - Showing Real Data Only
          </div>
          <p>
            All demo products, demo sellers, and demo orders are hidden. Only real approved stores (like Akbar Mart) and live Firestore records are shown. Saved in Firestore <code>settings/websiteSettings</code>.
          </p>
        </>
      )}
    </div>
  </section>
);

// =========================================================================
// 1. SUPER ADMIN DASHBOARD OVERVIEW
// =========================================================================
export const SuperAdminOverviewPanel: React.FC<{
  orders: MarketplaceOrder[];
  sellerOrders: SellerOrder[];
  sellers: SellerStore[];
  requests: SellerRequest[];
  products: Product[];
  payouts: PayoutRequest[];
  disputes: DisputeRecord[];
  demoMode?: boolean;
  togglingDemoMode?: boolean;
  onToggleDemoMode?: (next: boolean) => Promise<void>;
  onGoToTab: (tab: string) => void;
  onRefreshAll: () => void;
  loading: boolean;
}> = ({
  orders: rawOrders,
  sellerOrders: rawSellerOrders,
  sellers: rawSellers,
  requests: rawRequests,
  products: rawProducts,
  payouts: rawPayouts,
  disputes: rawDisputes,
  demoMode,
  togglingDemoMode,
  onToggleDemoMode,
  onGoToTab,
  onRefreshAll,
  loading,
}) => {
  const orders = safeArray<MarketplaceOrder>(rawOrders);
  const sellerOrders = safeArray<SellerOrder>(rawSellerOrders);
  const sellers = safeArray<SellerStore>(rawSellers);
  const requests = safeArray<SellerRequest>(rawRequests);
  const products = safeArray<Product>(rawProducts);
  const payouts = safeArray<PayoutRequest>(rawPayouts);
  const disputes = safeArray<DisputeRecord>(rawDisputes);

  const approvedDeliveredOrders = orders.filter(
    (o) =>
      o.orderStatus === 'delivered' &&
      (o.paymentApprovedByAdmin === true ||
        Boolean(o.paymentApprovedBy) ||
        o.paymentStatus === 'paid'),
  );
  const approvedDeliveredIds = new Set(approvedDeliveredOrders.map((o) => o.id));
  const totalSales = approvedDeliveredOrders.reduce(
    (sum, o) => sum + (Number(o.grandTotal) || 0),
    0,
  );
  const pendingRequests = requests.filter((r) => r.status === 'pending');
  const approvedSellers = sellers.filter((s) => s.status === 'approved').length;
  const totalCommission = sellerOrders
    .filter(
      (o) =>
        o.fulfillmentStatus === 'delivered' && approvedDeliveredIds.has(o.orderId),
    )
    .reduce((s, o) => s + (Number(o.commissionAmount) || 0), 0);
  const openDisputes = disputes.filter((d) => d.status === 'open' || d.status === 'investigating').length;
  const pendingPayouts = payouts.filter((p) => p.status === 'pending');
  const pendingPayoutTotal = pendingPayouts.reduce((s, p) => s + (Number(p.amount) || 0), 0);
  const activeProductsCount = products.filter((p) => p.status === 'active').length;

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="font-display font-extrabold text-xl sm:text-2xl text-slate-900">
            Super Admin Dashboard
          </h1>
          <p className="text-xs text-slate-500">
            Live marketplace summary across orders, sellers, payouts, and moderation.
          </p>
        </div>
        <button
          type="button"
          onClick={onRefreshAll}
          className="h-9 px-3.5 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 hover:bg-slate-50 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh Data
        </button>
      </div>

      {/* Live Firestore Data Mode */}
      <WebsiteControlsCard
        demoMode={demoMode}
        togglingDemoMode={togglingDemoMode}
        onToggleDemoMode={onToggleDemoMode}
      />

      {/* Primary 4 KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
            <span>Escrow Balance (Held Money)</span>
            <DollarSign className="w-4 h-4 text-amber-600" />
          </div>
          <div className="font-display font-extrabold text-xl text-slate-900 tabular-nums">
            {formatPkr(totalSales)}
          </div>
          <div className="text-[11px] text-emerald-700 font-semibold mt-1">
            Commission earned: {formatPkr(totalCommission)}
          </div>
        </div>

        <button
          type="button"
          onClick={() => onGoToTab('orders-disputes')}
          className="bg-white rounded-xl border border-slate-200 p-4 text-left hover:border-[#0B5ED7]/40 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
            <span>Total Orders</span>
            <ShoppingBag className="w-4 h-4 text-[#0B5ED7]" />
          </div>
          <div className="font-display font-extrabold text-xl text-slate-900 tabular-nums">
            {orders.length}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            {orders.filter((o) => o.orderStatus === 'pending').length} pending fulfillment
          </div>
        </button>

        <button
          type="button"
          onClick={() => onGoToTab('sellers')}
          className="bg-white rounded-xl border border-slate-200 p-4 text-left hover:border-[#0B5ED7]/40 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
            <span>Total Sellers</span>
            <Store className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="font-display font-extrabold text-xl text-slate-900 tabular-nums">
            {sellers.length}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            {approvedSellers} approved storefronts
          </div>
        </button>

        <button
          type="button"
          onClick={() => onGoToTab('seller-requests')}
          className="bg-white rounded-xl border border-slate-200 p-4 text-left hover:border-amber-400 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
            <span>Pending Requests</span>
            <Clock className="w-4 h-4 text-amber-600" />
          </div>
          <div className="font-display font-extrabold text-xl text-amber-600 tabular-nums">
            {pendingRequests.length}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            {requests.length} total applications
          </div>
        </button>
      </div>

      {/* Secondary Operational Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onGoToTab('moderation')}
          className="bg-white rounded-xl border border-slate-200 p-4 text-left hover:border-[#0B5ED7]/40 cursor-pointer"
        >
          <div className="text-[11px] font-semibold text-slate-500">Live Products</div>
          <div className="font-display font-bold text-lg text-slate-900 mt-1 tabular-nums">
            {activeProductsCount} / {products.length}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onGoToTab('orders-disputes')}
          className="bg-white rounded-xl border border-slate-200 p-4 text-left hover:border-[#0B5ED7]/40 cursor-pointer"
        >
          <div className="text-[11px] font-semibold text-slate-500">Open Disputes &amp; Refunds</div>
          <div className="font-display font-bold text-lg text-red-600 mt-1 tabular-nums">
            {openDisputes + orders.filter((o) => o.orderStatus === 'refund_requested').length}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onGoToTab('commission-payout')}
          className="bg-white rounded-xl border border-slate-200 p-4 text-left hover:border-[#0B5ED7]/40 cursor-pointer"
        >
          <div className="text-[11px] font-semibold text-slate-500">Pending Payouts</div>
          <div className="font-display font-bold text-lg text-slate-900 mt-1 tabular-nums">
            {pendingPayouts.length} ({formatPkr(pendingPayoutTotal)})
          </div>
        </button>

        <button
          type="button"
          onClick={() => onGoToTab('analytics')}
          className="bg-white rounded-xl border border-slate-200 p-4 text-left hover:border-[#0B5ED7]/40 cursor-pointer"
        >
          <div className="text-[11px] font-semibold text-slate-500">Analytics System</div>
          <div className="font-display font-bold text-sm text-[#0B5ED7] mt-1 inline-flex items-center gap-1">
            <TrendingUp className="w-4 h-4" /> View Sales &amp; Top Performers
          </div>
        </button>
      </div>

      {/* Quick Action Lists */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className={cardCls}>
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
            <span className="font-display font-bold text-sm text-slate-900">
              Pending Seller Requests ({pendingRequests.length})
            </span>
            <button
              type="button"
              onClick={() => onGoToTab('seller-requests')}
              className="text-xs font-semibold text-[#0B5ED7] hover:underline cursor-pointer"
            >
              Open Requests
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {pendingRequests.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                No pending seller applications.
              </div>
            ) : (
              pendingRequests.slice(0, 5).map((r) => (
                <div key={r.id} className="px-4 py-3 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <div className="font-bold text-slate-900 truncate">{r.store?.storeName}</div>
                    <div className="text-slate-500 truncate">
                      {r.verification?.fullName} · {r.store?.city}
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 font-bold text-[10px] uppercase shrink-0">
                    Pending
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className={cardCls}>
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
            <span className="font-display font-bold text-sm text-slate-900">
              Recent Live Orders ({orders.length})
            </span>
            <button
              type="button"
              onClick={() => onGoToTab('orders-disputes')}
              className="text-xs font-semibold text-[#0B5ED7] hover:underline cursor-pointer"
            >
              Manage Orders
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {orders.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">No live orders yet.</div>
            ) : (
              orders.slice(0, 5).map((o) => (
                <div key={o.id} className="px-4 py-3 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <div className="font-mono font-bold text-[#0B5ED7] truncate">{o.id}</div>
                    <div className="text-slate-500 truncate">
                      {o.buyerName} · {o.city}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-bold text-slate-900">{formatPkr(o.grandTotal)}</div>
                    <div className="text-[10px] uppercase font-semibold text-slate-500">
                      {o.orderStatus}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

// =========================================================================
// 2. SELLER MANAGEMENT (APPROVE / REJECT / SUSPEND / BLOCK / VIEW DETAILS)
// =========================================================================
export const SuperAdminSellersPanel: React.FC<{
  sellers: SellerStore[];
  requests: SellerRequest[];
  loading: boolean;
  onRefresh: () => void;
  onSellerAction: (
    seller: SellerStore,
    action: 'approved' | 'rejected' | 'suspended' | 'blocked',
  ) => Promise<void>;
  onPermanentDeleteUser: (
    seller: SellerStore,
    options?: { firestoreOnly?: boolean },
  ) => Promise<{ ok: boolean; authIamRequired?: boolean; message?: string }>;
}> = ({ sellers: rawSellers, requests: rawRequests, loading, onRefresh, onSellerAction, onPermanentDeleteUser }) => {
  const sellers = useMemo(() => safeArray<SellerStore>(rawSellers), [rawSellers]);
  const requests = useMemo(() => safeArray<SellerRequest>(rawRequests), [rawRequests]);
  const [filter, setFilter] = useState<'all' | 'pending' | 'approved' | 'suspended' | 'blocked' | 'rejected'>('all');
  const [search, setSearch] = useState('');
  const [detailSeller, setDetailSeller] = useState<SellerStore | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SellerStore | null>(null);
  const [deletingUser, setDeletingUser] = useState(false);
  const [deleteAuthWarning, setDeleteAuthWarning] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sellers.filter((s) => {
      const matchesFilter =
        filter === 'all'
          ? true
          : filter === 'blocked'
            ? s.status === 'suspended' && Boolean(s.isBlocked)
            : filter === 'suspended'
              ? s.status === 'suspended' && !s.isBlocked
              : s.status === filter;
      if (!matchesFilter) return false;
      if (!q) return true;
      return (
        (s.storeName || '').toLowerCase().includes(q) ||
        (s.city || '').toLowerCase().includes(q) ||
        (s.ownerId || '').toLowerCase().includes(q)
      );
    });
  }, [filter, search, sellers]);

  const linkedRequest = detailSeller
    ? requests.find((r) => r.uid === detailSeller.ownerId)
    : undefined;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display font-bold text-xl text-slate-900">
            Seller Management ({sellers.length})
          </h2>
          <p className="text-xs text-slate-500">
            Approve, reject, suspend, or block verified seller storefronts and inspect seller details.
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          className="h-8 px-3 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {(['all', 'pending', 'approved', 'suspended', 'blocked', 'rejected'] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`h-8 px-3 rounded-lg text-xs font-bold capitalize border cursor-pointer ${
                filter === f
                  ? 'bg-[#0B5ED7] text-white border-[#0B5ED7]'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {f}
            </button>
          ))}
        </div>
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search store or city..."
          className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs outline-none focus:border-[#0B5ED7] w-full sm:w-64"
        />
      </div>

      <div className={cardCls}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px]">
            <thead>
              <tr>
                <th className={thCls}>Store</th>
                <th className={thCls}>City</th>
                <th className={thCls}>Commission</th>
                <th className={thCls}>Status</th>
                <th className={`${thCls} text-right`}>Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-xs text-slate-400">
                    No sellers match this filter.
                  </td>
                </tr>
              ) : (
                filtered.map((s) => {
                  const statusLabel = s.isBlocked ? 'blocked' : s.status;
                  return (
                    <tr key={s.sellerId} className="hover:bg-slate-50/70">
                      <td className={tdCls}>
                        <div className="flex items-center gap-2.5">
                          {s.logo ? (
                            <img
                              src={s.logo}
                              alt={s.storeName}
                              className="w-8 h-8 rounded-full object-cover border border-slate-200 shrink-0"
                            />
                          ) : (
                            <div className="w-8 h-8 rounded-full bg-[#0B5ED7] text-white font-bold flex items-center justify-center shrink-0">
                              {(s.storeName || 'S').charAt(0).toUpperCase()}
                            </div>
                          )}
                          <div>
                            <div className="font-bold text-slate-900">{s.storeName || 'Store'}</div>
                            <div className="text-[11px] text-slate-400 font-mono">{s.sellerId}</div>
                          </div>
                        </div>
                      </td>
                      <td className={tdCls}>
                        <div>{s.city || '—'}</div>
                        <div className="text-[11px] text-slate-400">
                          {[s.province, s.country].filter(Boolean).join(', ') || '—'}
                        </div>
                      </td>
                      <td className={`${tdCls} font-semibold tabular-nums`}>{s.commissionRate ?? 10}%</td>
                      <td className={tdCls}>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            statusLabel === 'approved'
                              ? 'bg-emerald-100 text-emerald-700'
                              : statusLabel === 'pending'
                                ? 'bg-amber-100 text-amber-700'
                                : statusLabel === 'suspended'
                                  ? 'bg-orange-100 text-orange-700'
                                  : 'bg-red-100 text-red-700'
                          }`}
                        >
                          {statusLabel}
                        </span>
                      </td>
                      <td className={`${tdCls} text-right whitespace-nowrap space-x-1`}>
                        <button
                          type="button"
                          onClick={() => setDetailSeller(s)}
                          className="h-7 px-2.5 rounded-lg border border-slate-200 text-slate-700 font-semibold hover:bg-slate-100 cursor-pointer inline-flex items-center gap-1"
                        >
                          <Eye className="w-3 h-3" /> Details
                        </button>
                        {statusLabel !== 'approved' && (
                          <button
                            type="button"
                            onClick={() => void onSellerAction(s, 'approved')}
                            className="h-7 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer inline-flex items-center gap-1"
                          >
                            <CheckCircle2 className="w-3 h-3" /> Approve
                          </button>
                        )}
                        {statusLabel !== 'rejected' && (
                          <button
                            type="button"
                            onClick={() => void onSellerAction(s, 'rejected')}
                            className="h-7 px-2.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold cursor-pointer inline-flex items-center gap-1"
                          >
                            <XCircle className="w-3 h-3" /> Reject
                          </button>
                        )}
                        {statusLabel !== 'suspended' && (
                          <button
                            type="button"
                            onClick={() => void onSellerAction(s, 'suspended')}
                            className="h-7 px-2.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-semibold cursor-pointer inline-flex items-center gap-1"
                          >
                            <PauseCircle className="w-3 h-3" /> Suspend
                          </button>
                        )}
                        {statusLabel !== 'blocked' && (
                          <button
                            type="button"
                            onClick={() => void onSellerAction(s, 'blocked')}
                            className="h-7 px-2.5 rounded-lg bg-slate-900 hover:bg-black text-white font-semibold cursor-pointer inline-flex items-center gap-1"
                          >
                            <Ban className="w-3 h-3" /> Block
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteAuthWarning(null);
                            setDeleteTarget(s);
                          }}
                          className="h-7 px-2.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold cursor-pointer inline-flex items-center gap-1"
                        >
                          <Trash2 className="w-3 h-3" /> Permanently Delete User
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Seller Detail Modal */}
      {detailSeller && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[88vh] overflow-y-auto p-6 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                {detailSeller.logo ? (
                  <img
                    src={detailSeller.logo}
                    alt={detailSeller.storeName}
                    className="w-12 h-12 rounded-full object-cover border border-slate-200"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-full bg-[#0B5ED7] text-white font-bold text-lg flex items-center justify-center">
                    {(detailSeller.storeName || 'S').charAt(0).toUpperCase()}
                  </div>
                )}
                <div>
                  <h3 className="font-display font-extrabold text-lg text-slate-900">
                    {detailSeller.storeName}
                  </h3>
                  <p className="text-xs text-slate-500">
                    ID: {detailSeller.sellerId} · Status:{' '}
                    <strong className="uppercase">
                      {detailSeller.isBlocked ? 'blocked' : detailSeller.status}
                    </strong>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDetailSeller(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {detailSeller.banner && (
              <img
                src={detailSeller.banner}
                alt="Store banner"
                className="w-full h-32 object-cover rounded-xl border border-slate-200"
              />
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3.5 rounded-xl bg-slate-50 space-y-1">
                <div className="font-bold text-slate-900 uppercase text-[11px]">Store Info</div>
                <div><strong>City:</strong> {detailSeller.city}</div>
                <div><strong>Tagline:</strong> {detailSeller.tagline}</div>
                <div><strong>Commission:</strong> {detailSeller.commissionRate ?? 10}%</div>
                <div><strong>Description:</strong> {detailSeller.description}</div>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 space-y-1">
                <div className="font-bold text-slate-900 uppercase text-[11px]">Owner &amp; KYC</div>
                <div><strong>Owner UID:</strong> <span className="font-mono">{detailSeller.ownerId}</span></div>
                <div><strong>Full Name:</strong> {linkedRequest?.verification?.fullName || '—'}</div>
                <div><strong>Phone:</strong> <span dir="ltr">{formatPhoneForDisplay(linkedRequest?.verification?.phone) || '—'}</span></div>
                <div><strong>CNIC:</strong> {linkedRequest?.verification?.cnicNumber || '—'}</div>
                <div><strong>Address:</strong> {linkedRequest?.verification?.businessAddress || '—'}</div>
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  void onSellerAction(detailSeller, 'approved');
                  setDetailSeller(null);
                }}
                className="h-9 px-3.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold cursor-pointer"
              >
                Approve
              </button>
              <button
                type="button"
                onClick={() => {
                  void onSellerAction(detailSeller, 'rejected');
                  setDetailSeller(null);
                }}
                className="h-9 px-3.5 rounded-lg bg-rose-600 text-white text-xs font-semibold cursor-pointer"
              >
                Reject
              </button>
              <button
                type="button"
                onClick={() => {
                  void onSellerAction(detailSeller, 'suspended');
                  setDetailSeller(null);
                }}
                className="h-9 px-3.5 rounded-lg bg-amber-500 text-white text-xs font-semibold cursor-pointer"
              >
                Suspend
              </button>
              <button
                type="button"
                onClick={() => {
                  void onSellerAction(detailSeller, 'blocked');
                  setDetailSeller(null);
                }}
                className="h-9 px-3.5 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer"
              >
                Block
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = detailSeller;
                  setDetailSeller(null);
                  setDeleteAuthWarning(null);
                  setDeleteTarget(target);
                }}
                className="h-9 px-3.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" /> Permanently Delete User
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Permanent Delete User Confirm Popup */}
      {deleteTarget && (
        <div className="fixed inset-0 z-[60] bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-full bg-red-100 text-red-600 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-display font-extrabold text-base text-slate-900">
                    Permanently Delete User?
                  </h3>
                  <p className="text-xs text-slate-500 truncate">
                    {deleteTarget.storeName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={deletingUser}
                onClick={() => setDeleteTarget(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs space-y-1">
              <div><strong>Store:</strong> {deleteTarget.storeName}</div>
              <div>
                <strong>Email:</strong>{' '}
                {requests.find((r) => r.uid === deleteTarget.ownerId)?.email || 'Linked Firebase User'}
              </div>
              <div>
                <strong>Owner UID:</strong> <span className="font-mono">{deleteTarget.ownerId}</span>
              </div>
            </div>

            <div className="rounded-xl bg-red-50 border border-red-200 p-3.5 text-xs text-red-800 space-y-1.5">
              <div className="font-bold">This permanent action will:</div>
              <ul className="list-disc pl-4 space-y-1">
                <li>Remove this user from <strong>Firebase Auth</strong> so their Gmail can register again.</li>
                <li>Delete their document from Firestore <strong>users</strong>, seller storefront, KYC, and requests.</li>
                <li>Permanently delete all <strong>products</strong> listed by this user.</li>
                <li>Anonymize their old orders as <strong>&quot;Deleted User&quot;</strong>.</li>
              </ul>
            </div>

            {deleteAuthWarning && (
              <div className="rounded-xl bg-amber-50 border border-amber-300 p-3.5 text-xs text-amber-900 space-y-2">
                <div className="font-bold">Firebase Auth Admin Permission Required</div>
                <p>{deleteAuthWarning}</p>
                <button
                  type="button"
                  disabled={deletingUser}
                  onClick={async () => {
                    setDeletingUser(true);
                    const res = await onPermanentDeleteUser(deleteTarget, { firestoreOnly: true });
                    setDeletingUser(false);
                    if (res.ok) {
                      setDeleteTarget(null);
                      setDeleteAuthWarning(null);
                    }
                  }}
                  className="h-8 px-3 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                >
                  Delete Firestore Data &amp; Products Only
                </button>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={deletingUser}
                onClick={() => setDeleteTarget(null)}
                className="h-9 px-4 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingUser}
                onClick={async () => {
                  setDeleteAuthWarning(null);
                  setDeletingUser(true);
                  const res = await onPermanentDeleteUser(deleteTarget);
                  setDeletingUser(false);
                  if (res.ok) {
                    setDeleteTarget(null);
                  } else if (res.authIamRequired) {
                    setDeleteAuthWarning(
                      res.message ||
                        'Grant roles/firebaseauth.admin in IAM on project abbaishub to delete Firebase Auth users from Super Admin.',
                    );
                  }
                }}
                className="h-9 px-4 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {deletingUser ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Deleting User...
                  </>
                ) : (
                  <>
                    <Trash2 className="w-3.5 h-3.5" />
                    Confirm Permanent Delete
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// =========================================================================
// 3. PRODUCT MODERATION (APPROVE / REJECT / SUSPEND ONLY — NO ADD / EDIT)
// =========================================================================
export const SuperAdminModerationPanel: React.FC<{
  products: Product[];
  loading: boolean;
  onRefresh: () => void;
  onModerateProduct: (
    product: Product,
    action: 'approved' | 'rejected' | 'suspended',
  ) => Promise<void>;
  onRemoveProductVideo?: (product: Product) => Promise<void>;
}> = ({ products: rawProducts, loading, onRefresh, onModerateProduct, onRemoveProductVideo }) => {
  const products = useMemo(() => safeArray<Product>(rawProducts), [rawProducts]);
  const [filter, setFilter] = useState<'all' | 'active' | 'draft' | 'archived'>('all');
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (filter !== 'all' && p.status !== filter) return false;
      if (!q) return true;
      return (
        (p.title || '').toLowerCase().includes(q) ||
        (p.sellerName || '').toLowerCase().includes(q) ||
        (p.categoryName || '').toLowerCase().includes(q) ||
        (p.sku || '').toLowerCase().includes(q)
      );
    });
  }, [filter, products, search]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display font-bold text-xl text-slate-900">
            Product Moderation ({products.length})
          </h2>
          <p className="text-xs text-slate-500">
            Approve, reject, or suspend seller-listed products. Direct adding or editing is disabled here.
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          className="h-8 px-3 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh Products
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'all' as const, label: 'All' },
            { id: 'active' as const, label: 'Approved / Active' },
            { id: 'draft' as const, label: 'Suspended / Draft' },
            { id: 'archived' as const, label: 'Rejected / Archived' },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`h-8 px-3 rounded-lg text-xs font-bold border cursor-pointer ${
                filter === f.id
                  ? 'bg-[#0B5ED7] text-white border-[#0B5ED7]'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search product, seller, SKU..."
          className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs outline-none focus:border-[#0B5ED7] w-full sm:w-64"
        />
      </div>

      <div className={cardCls}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px]">
            <thead>
              <tr>
                <th className={thCls}>Product</th>
                <th className={thCls}>Seller</th>
                <th className={thCls}>Category</th>
                <th className={thCls}>Price / Stock</th>
                <th className={thCls}>Moderation Status</th>
                <th className={`${thCls} text-right`}>Moderate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-xs text-slate-400">
                    No products found in Firestore matching this filter.
                  </td>
                </tr>
              ) : (
                filtered.map((p) => {
                  const modState =
                    p.moderationStatus ||
                    (p.status === 'active'
                      ? 'approved'
                      : p.status === 'archived'
                        ? 'rejected'
                        : 'suspended');
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className={tdCls}>
                        <div className="flex items-center gap-2.5">
                          {(p.images?.[0] || p.imageUrl) ? (
                            <img
                              src={p.images?.[0] || p.imageUrl}
                              alt={p.title}
                              className="w-9 h-9 rounded-md object-cover border border-slate-200 shrink-0"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-md bg-slate-100 flex items-center justify-center text-slate-400 shrink-0">
                              <Package className="w-4 h-4" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900 truncate max-w-[220px]">
                              {p.title}
                            </div>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-[11px] text-slate-400 font-mono">{p.sku}</span>
                              {hasProductVideo(p) && (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-50 border border-blue-200 text-[#0B5ED7] text-[10px] font-bold">
                                  <Video className="w-2.5 h-2.5" />
                                  {p.uploadedVideoUrl
                                    ? 'MP4'
                                    : (() => {
                                        const plat =
                                          p.videoPlatform || detectVideoPlatform(p.videoLink);
                                        return plat ? VIDEO_PLATFORM_LABELS[plat] : 'Video';
                                      })()}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className={tdCls}>{p.sellerName || p.sellerId}</td>
                      <td className={tdCls}>{p.categoryName || p.categoryId}</td>
                      <td className={`${tdCls} tabular-nums`}>
                        <div className="font-bold text-slate-900">{formatPkr(p.price)}</div>
                        <div className="text-[11px] text-slate-400">Stock: {p.stock}</div>
                      </td>
                      <td className={tdCls}>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            modState === 'approved'
                              ? 'bg-emerald-100 text-emerald-700'
                              : modState === 'suspended'
                                ? 'bg-amber-100 text-amber-700'
                                : 'bg-red-100 text-red-700'
                          }`}
                        >
                          {modState}
                        </span>
                      </td>
                      <td className={`${tdCls} text-right whitespace-nowrap space-x-1`}>
                        {modState !== 'approved' && (
                          <button
                            type="button"
                            onClick={() => void onModerateProduct(p, 'approved')}
                            className="h-7 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer inline-flex items-center gap-1"
                          >
                            <CheckCircle2 className="w-3 h-3" /> Approve
                          </button>
                        )}
                        {modState !== 'suspended' && (
                          <button
                            type="button"
                            onClick={() => void onModerateProduct(p, 'suspended')}
                            className="h-7 px-2.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-semibold cursor-pointer inline-flex items-center gap-1"
                          >
                            <PauseCircle className="w-3 h-3" /> Suspend
                          </button>
                        )}
                        {modState !== 'rejected' && (
                          <button
                            type="button"
                            onClick={() => void onModerateProduct(p, 'rejected')}
                            className="h-7 px-2.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold cursor-pointer inline-flex items-center gap-1"
                          >
                            <XCircle className="w-3 h-3" /> Reject
                          </button>
                        )}
                        {hasProductVideo(p) && onRemoveProductVideo && (
                          <button
                            type="button"
                            onClick={() => void onRemoveProductVideo(p)}
                            className="h-7 px-2.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 font-semibold cursor-pointer inline-flex items-center gap-1"
                          >
                            <Trash2 className="w-3 h-3" /> Remove Video
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

// =========================================================================
// 4. ORDERS & DISPUTES (VIEW ORDERS, DISPUTE LIST, REFUND APPROVE/REJECT)
// =========================================================================
export const SuperAdminOrdersDisputesPanel: React.FC<{
  orders: MarketplaceOrder[];
  disputes: DisputeRecord[];
  loading: boolean;
  onRefresh: () => void;
  onUpdateOrderStatus: (orderId: string, status: MarketplaceOrder['orderStatus']) => Promise<void>;
  onResolveDispute: (dispute: DisputeRecord, decision: 'resolved' | 'rejected') => Promise<void>;
  onDirectRefundDecision: (order: MarketplaceOrder, approve: boolean) => Promise<void>;
}> = ({
  orders: rawOrders,
  disputes: rawDisputes,
  loading,
  onRefresh,
  onUpdateOrderStatus,
  onResolveDispute,
  onDirectRefundDecision,
}) => {
  const orders = useMemo(() => safeArray<MarketplaceOrder>(rawOrders), [rawOrders]);
  const disputes = useMemo(() => safeArray<DisputeRecord>(rawDisputes), [rawDisputes]);
  const [orderStatusFilter, setOrderStatusFilter] = useState<'all' | MarketplaceOrder['orderStatus']>('all');
  const [selectedOrder, setSelectedOrder] = useState<MarketplaceOrder | null>(null);

  const filteredOrders = useMemo(
    () =>
      orders.filter((o) =>
        orderStatusFilter === 'all' ? true : o.orderStatus === orderStatusFilter,
      ),
    [orderStatusFilter, orders],
  );

  const refundRequestedOrders = orders.filter((o) => o.orderStatus === 'refund_requested');

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display font-bold text-xl text-slate-900">
            Orders &amp; Disputes Management
          </h2>
          <p className="text-xs text-slate-500">
            Track customer orders, inspect dispute claims, and approve or reject refund requests.
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          className="h-8 px-3 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {/* Disputes & Refund Requests */}
      <div className={cardCls}>
        <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2 font-display font-bold text-sm text-slate-900">
            <AlertTriangle className="w-4 h-4 text-amber-600" />
            Disputes &amp; Refund Requests ({disputes.length})
          </div>
          <span className="text-xs text-slate-500">
            Refund requested orders: {refundRequestedOrders.length}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px]">
            <thead>
              <tr>
                <th className={thCls}>Order ID</th>
                <th className={thCls}>Type</th>
                <th className={thCls}>Reason</th>
                <th className={thCls}>Status</th>
                <th className={`${thCls} text-right`}>Refund Decision</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {disputes.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-xs text-slate-400">
                    No buyer disputes recorded in Firestore.
                  </td>
                </tr>
              ) : (
                disputes.map((d) => (
                  <tr key={d.id} className="hover:bg-slate-50/70">
                    <td className={`${tdCls} font-mono font-bold text-[#0B5ED7]`}>#{d.orderId}</td>
                    <td className={`${tdCls} uppercase font-semibold`}>{d.type}</td>
                    <td className={tdCls}>{d.reason}</td>
                    <td className={tdCls}>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          d.status === 'resolved'
                            ? 'bg-emerald-100 text-emerald-700'
                            : d.status === 'rejected'
                              ? 'bg-red-100 text-red-700'
                              : 'bg-amber-100 text-amber-700'
                        }`}
                      >
                        {d.status}
                      </span>
                    </td>
                    <td className={`${tdCls} text-right whitespace-nowrap space-x-1.5`}>
                      <button
                        type="button"
                        onClick={() => void onResolveDispute(d, 'resolved')}
                        className="h-7 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer inline-flex items-center gap-1"
                      >
                        <CheckCircle2 className="w-3 h-3" /> Approve Refund
                      </button>
                      <button
                        type="button"
                        onClick={() => void onResolveDispute(d, 'rejected')}
                        className="h-7 px-2.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold cursor-pointer inline-flex items-center gap-1"
                      >
                        <XCircle className="w-3 h-3" /> Reject Refund
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* All Orders */}
      <div className={cardCls}>
        <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div className="font-display font-bold text-sm text-slate-900">
            All Customer Orders ({filteredOrders.length})
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                'all',
                'pending',
                'confirmed',
                'packed',
                'shipped',
                'out_for_delivery',
                'delivered',
                'refund_requested',
                'refunded',
                'cancelled',
              ] as const
            ).map(
              (f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setOrderStatusFilter(f)}
                  className={`h-7 px-2.5 rounded-lg text-[11px] font-bold capitalize border cursor-pointer ${
                    orderStatusFilter === f
                      ? 'bg-[#0B5ED7] text-white border-[#0B5ED7]'
                      : 'bg-white text-slate-600 border-slate-200'
                  }`}
                >
                  {f === 'pending' ? 'Placed' : f.replace(/_/g, ' ')}
                </button>
              ),
            )}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px]">
            <thead>
              <tr>
                <th className={thCls}>Order ID</th>
                <th className={thCls}>Buyer</th>
                <th className={thCls}>Payment</th>
                <th className={thCls}>Total</th>
                <th className={thCls}>Status</th>
                <th className={`${thCls} text-right`}>Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredOrders.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-xs text-slate-400">
                    No orders found in this filter.
                  </td>
                </tr>
              ) : (
                filteredOrders.map((o) => (
                  <tr key={o.id} className="hover:bg-slate-50/70">
                    <td className={`${tdCls} font-mono font-bold text-[#0B5ED7]`}>{o.id}</td>
                    <td className={tdCls}>
                      <div className="font-semibold text-slate-900">{o.buyerName}</div>
                      <div className="text-[11px] text-slate-400" dir="ltr">
                        {formatPhoneForDisplay(o.buyerPhone)} · {o.city}
                      </div>
                    </td>
                    <td className={`${tdCls} uppercase`}>
                      <div>{o.paymentMethod}</div>
                      {(() => {
                        const pBadge = getOrderPaymentStatusBadge(
                          getEffectivePaymentStatus(o),
                          o.paymentMethod,
                        );
                        return (
                          <span className={`inline-block mt-0.5 px-1.5 py-0.5 rounded border text-[10px] font-bold uppercase ${pBadge.className}`}>
                            {pBadge.label}
                          </span>
                        );
                      })()}
                    </td>
                    <td className={`${tdCls} font-bold tabular-nums`}>{formatPkr(o.grandTotal)}</td>
                    <td className={tdCls}>
                      <select
                        value={o.orderStatus === 'placed' ? 'pending' : o.orderStatus}
                        onChange={(e) =>
                          void onUpdateOrderStatus(
                            o.id,
                            e.target.value as MarketplaceOrder['orderStatus'],
                          )
                        }
                        className="h-8 px-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold"
                      >
                        <option value="pending">Placed</option>
                        <option value="confirmed">Confirmed</option>
                        <option value="packed">Packed</option>
                        <option value="shipped">Shipped</option>
                        <option value="out_for_delivery">Out for Delivery</option>
                        <option value="delivered">Delivered</option>
                        <option value="refund_requested">Refund Requested</option>
                        <option value="refunded">Refunded</option>
                        <option value="cancelled">Cancelled</option>
                      </select>
                    </td>
                    <td className={`${tdCls} text-right whitespace-nowrap space-x-1`}>
                      <button
                        type="button"
                        onClick={() => setSelectedOrder(o)}
                        className="h-7 px-2.5 rounded-lg border border-slate-200 text-slate-700 font-semibold hover:bg-slate-100 cursor-pointer inline-flex items-center gap-1"
                      >
                        <Eye className="w-3 h-3" /> View
                      </button>
                      {o.orderStatus === 'refund_requested' && (
                        <>
                          <button
                            type="button"
                            onClick={() => void onDirectRefundDecision(o, true)}
                            className="h-7 px-2.5 rounded-lg bg-emerald-600 text-white font-semibold cursor-pointer"
                          >
                            Approve Refund
                          </button>
                          <button
                            type="button"
                            onClick={() => void onDirectRefundDecision(o, false)}
                            className="h-7 px-2.5 rounded-lg bg-red-600 text-white font-semibold cursor-pointer"
                          >
                            Reject
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Order Detail Modal */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full max-h-[88vh] overflow-y-auto p-6 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-display font-extrabold text-lg text-slate-900">
                  Order #{selectedOrder.id}
                </h3>
                <p className="text-xs text-slate-500" dir="ltr">
                  {selectedOrder.buyerName} · {formatPhoneForDisplay(selectedOrder.buyerPhone)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 text-xs space-y-1">
              <div>
                <strong>Address:</strong>{' '}
                {[
                  selectedOrder.shippingAddress,
                  [selectedOrder.city, selectedOrder.province].filter(Boolean).join(', '),
                  selectedOrder.postalCode,
                  selectedOrder.country,
                ]
                  .filter(Boolean)
                  .join(', ')}
              </div>
              <div>
                <strong>Payment:</strong> {selectedOrder.paymentMethod.toUpperCase()}{' '}
                {(() => {
                  const pBadge = getOrderPaymentStatusBadge(
                    getEffectivePaymentStatus(selectedOrder),
                    selectedOrder.paymentMethod,
                  );
                  return (
                    <span className={`ml-1 px-1.5 py-0.5 rounded border text-[10px] font-bold uppercase ${pBadge.className}`}>
                      {pBadge.label}
                    </span>
                  );
                })()}
              </div>
              <div><strong>Status:</strong> {selectedOrder.orderStatus.toUpperCase()}</div>
            </div>
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
              {safeArray(selectedOrder.items).map((item, i) => (
                <div key={`${item.productId}-${i}`} className="px-3.5 py-2.5 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-semibold text-slate-900">{item.title}</div>
                    <div className="text-slate-400">
                      Seller: {item.sellerName} · Qty {item.quantity}
                    </div>
                  </div>
                  <div className="font-bold tabular-nums">{formatPkr(item.price * item.quantity)}</div>
                </div>
              ))}
            </div>
            <div className="flex items-center justify-between text-sm font-extrabold pt-1">
              <span>Grand Total</span>
              <span className="text-[#0B5ED7]">{formatPkr(selectedOrder.grandTotal)}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// =========================================================================
// 5. COMMISSION & PAYOUT
// =========================================================================
export const SuperAdminCommissionPayoutPanel: React.FC<{
  commissionRate: number;
  setCommissionRate: (val: number) => void;
  onSaveCommission: () => Promise<void>;
  sellers: SellerStore[];
  sellerVerifications: SellerVerification[];
  sellerOrders: SellerOrder[];
  orders?: MarketplaceOrder[];
  payouts: PayoutRequest[];
  onUpdatePayoutStatus: (
    po: PayoutRequest,
    status: PayoutRequest['status'],
    paidVia?: string,
    meta?: { adminTid?: string; proofUrl?: string; adminNote?: string },
  ) => Promise<void>;
}> = ({
  commissionRate,
  setCommissionRate,
  onSaveCommission,
  sellers: rawSellers,
  sellerVerifications: rawSellerVerifications,
  sellerOrders: rawSellerOrders,
  orders: rawOrders,
  payouts: rawPayouts,
  onUpdatePayoutStatus,
}) => {
  const sellers = useMemo(() => safeArray<SellerStore>(rawSellers), [rawSellers]);
  const sellerVerifications = useMemo(
    () => safeArray<SellerVerification>(rawSellerVerifications),
    [rawSellerVerifications],
  );
  const sellerOrders = useMemo(() => safeArray<SellerOrder>(rawSellerOrders), [rawSellerOrders]);
  const orders = useMemo(
    () => (rawOrders ? safeArray<MarketplaceOrder>(rawOrders) : undefined),
    [rawOrders],
  );
  const payouts = useMemo(() => safeArray<PayoutRequest>(rawPayouts), [rawPayouts]);
  const [payoutFilter, setPayoutFilter] = useState<'all' | 'pending' | 'approved' | 'paid' | 'rejected'>('all');
  const [payModal, setPayModal] = useState<{ po: PayoutRequest; paidVia: string } | null>(null);
  const [payRefTid, setPayRefTid] = useState('');
  const [payProofUrl, setPayProofUrl] = useState('');
  const [payNote, setPayNote] = useState('');
  const [payBusy, setPayBusy] = useState(false);

  const isExcludedOrder = (status: SellerOrder['fulfillmentStatus']) =>
    status === 'cancelled' || status === 'refunded' || status === 'return_requested';

  const approvedDeliveredOrderIds = useMemo(() => {
    if (!orders) return null;
    return new Set(
      orders
        .filter(
          (o) =>
            o.orderStatus === 'delivered' &&
            (o.paymentApprovedByAdmin === true ||
              Boolean(o.paymentApprovedBy) ||
              o.paymentStatus === 'paid'),
        )
        .map((o) => o.id),
    );
  }, [orders]);

  const activeSellerOrders = useMemo(
    () => sellerOrders.filter((o) => !isExcludedOrder(o.fulfillmentStatus)),
    [sellerOrders],
  );

  const deliveredApprovedSellerOrders = useMemo(
    () =>
      activeSellerOrders.filter(
        (o) =>
          o.fulfillmentStatus === 'delivered' &&
          (!approvedDeliveredOrderIds || approvedDeliveredOrderIds.has(o.orderId)),
      ),
    [activeSellerOrders, approvedDeliveredOrderIds],
  );

  const totalSaleVolume = deliveredApprovedSellerOrders.reduce(
    (s, o) => s + (Number(o.subtotal) || 0),
    0,
  );
  const totalCommissionEarned = deliveredApprovedSellerOrders.reduce(
    (s, o) => s + (Number(o.commissionAmount) || 0),
    0,
  );
  const deliveredNetTotal = deliveredApprovedSellerOrders.reduce(
    (s, o) => s + (Number(o.sellerNetAmount) || 0),
    0,
  );
  const pendingDeliveryEscrow = activeSellerOrders
    .filter((o) => o.fulfillmentStatus !== 'delivered')
    .reduce((s, o) => s + (Number(o.sellerNetAmount) || 0), 0);
  const paidPayoutTotal = payouts
    .filter((p) => p.status === 'paid')
    .reduce((s, p) => s + (Number(p.amount) || 0), 0);
  const requestedPayoutTotal = payouts
    .filter((p) => p.status === 'pending' || p.status === 'approved')
    .reduce((s, p) => s + (Number(p.amount) || 0), 0);
  const availableForPayoutTotal = Math.max(0, deliveredNetTotal - paidPayoutTotal - requestedPayoutTotal);

  const filteredPayouts = payouts.filter((p) =>
    payoutFilter === 'all' ? true : p.status === payoutFilter,
  );

  // Combine per-seller escrow balance + saved JazzCash / Easypaisa / Bank payout details
  const sellerBalances = useMemo(() => {
    const sellerIds = new Set<string>();
    sellers.forEach((s) => sellerIds.add(s.sellerId));
    sellerOrders.forEach((so) => sellerIds.add(so.sellerId));
    payouts.forEach((po) => sellerIds.add(po.sellerId));

    return Array.from(sellerIds)
      .map((sellerId) => {
        const store = sellers.find((s) => s.sellerId === sellerId);
        const ver = sellerVerifications.find(
          (v) => v.sellerId === sellerId || (store && v.ownerId === store.ownerId),
        );
        const ordersForSeller = activeSellerOrders.filter((so) => so.sellerId === sellerId);
        const payoutsForSeller = payouts.filter((po) => po.sellerId === sellerId);

        const sales = ordersForSeller.reduce((sum, o) => sum + (Number(o.subtotal) || 0), 0);
        const commission = ordersForSeller.reduce(
          (sum, o) => sum + (Number(o.commissionAmount) || 0),
          0,
        );
        const pendingEscrow = ordersForSeller
          .filter((o) => o.fulfillmentStatus !== 'delivered')
          .reduce((sum, o) => sum + (Number(o.sellerNetAmount) || 0), 0);
        const deliveredNet = ordersForSeller
          .filter((o) => o.fulfillmentStatus === 'delivered')
          .reduce((sum, o) => sum + (Number(o.sellerNetAmount) || 0), 0);
        const paid = payoutsForSeller
          .filter((p) => p.status === 'paid')
          .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
        const requested = payoutsForSeller
          .filter((p) => p.status === 'pending' || p.status === 'approved')
          .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
        const available = Math.max(0, deliveredNet - paid - requested);

        const storeName =
          store?.storeName ||
          ordersForSeller[0]?.sellerName ||
          payoutsForSeller[0]?.sellerName ||
          ver?.businessName ||
          sellerId;

        return {
          sellerId,
          storeName,
          sales,
          commission,
          pendingEscrow,
          available,
          paid,
          requested,
          ver,
        };
      })
      .filter((row) => row.sales > 0 || row.paid > 0 || row.requested > 0 || Boolean(row.ver))
      .sort((a, b) => b.available + b.pendingEscrow - (a.available + a.pendingEscrow));
  }, [activeSellerOrders, payouts, sellerOrders, sellerVerifications, sellers]);

  const formatMethodLabel = (method?: PayoutRequest['payoutMethod'] | SellerVerification['payoutMethod']) => {
    if (method === 'jazzcash') return 'JazzCash';
    if (method === 'easypaisa') return 'Easypaisa';
    if (method === 'bank') return 'Bank Transfer';
    return 'Bank / Mobile';
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display font-bold text-xl text-slate-900">
            Commission &amp; Seller Payouts (Admin Escrow)
          </h2>
          <p className="text-xs text-slate-500">
            Customer payments via JazzCash, Easypaisa, Bank, and Card are held by Admin first. Once an order is Delivered, seller earnings move to Available for Payout for settlement.
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            exportToCsv('abbasihub-financial-settlement-report.csv', [
              ['Seller ID', 'Store Name', 'Sales PKR', 'Platform Commission PKR', 'Pending Escrow PKR', 'Available Payout PKR', 'Requested PKR', 'Paid Out PKR'],
              ...sellerBalances.map((r) => [
                r.sellerId,
                r.storeName,
                r.sales,
                r.commission,
                r.pendingEscrow,
                r.available,
                r.requested,
                r.paid,
              ]),
            ])
          }
          className="h-9 px-3.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" /> Export Settlement CSV
        </button>
      </div>

      {/* 4 Escrow & Commission Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="text-xs text-slate-500 mb-1">Total Seller Sales</div>
          <div className="font-display font-extrabold text-xl text-slate-900 tabular-nums">
            {formatPkr(totalSaleVolume)}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">Excludes cancelled &amp; refunded</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="text-xs text-slate-500 mb-1">Admin Commission Earned</div>
          <div className="font-display font-extrabold text-xl text-[#0B5ED7] tabular-nums">
            {formatPkr(totalCommissionEarned)}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">Default {commissionRate}% platform fee</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="text-xs text-slate-500 mb-1">Pending / Available Escrow</div>
          <div className="font-display font-extrabold text-xl text-amber-600 tabular-nums">
            {formatPkr(pendingDeliveryEscrow + availableForPayoutTotal + requestedPayoutTotal)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
            {formatPkr(availableForPayoutTotal)} unlocked · {formatPkr(pendingDeliveryEscrow)} awaiting delivery
          </div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="text-xs text-slate-500 mb-1">Paid Payouts</div>
          <div className="font-display font-extrabold text-xl text-emerald-700 tabular-nums">
            {formatPkr(paidPayoutTotal)}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">Settled to sellers</div>
        </div>
      </div>

      {/* Global Commission Setting */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
        <div className="font-display font-bold text-sm text-slate-900 flex items-center gap-2">
          <Percent className="w-4 h-4 text-[#0B5ED7]" /> Global Commission Setting
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Commission Rate (%)
            </label>
            <input
              type="number"
              min={0}
              max={50}
              value={commissionRate}
              onChange={(e) => setCommissionRate(Number(e.target.value))}
              className="w-32 h-10 px-3 rounded-lg border border-slate-200 text-sm font-bold tabular-nums outline-none focus:border-[#0B5ED7]"
            />
          </div>
          <button
            type="button"
            onClick={() => void onSaveCommission()}
            className="h-10 px-5 rounded-lg bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-xs font-semibold cursor-pointer"
          >
            Save Commission %
          </button>
          <div className="text-xs text-slate-600 bg-slate-50 px-3 py-2.5 rounded-lg border border-slate-200">
            Example Rs 10,000 sale → Platform Commission:{' '}
            <strong className="text-[#0B5ED7]">{formatPkr(100 * commissionRate)}</strong> · Seller Net:{' '}
            <strong className="text-emerald-700">{formatPkr(10000 - 100 * commissionRate)}</strong>
          </div>
        </div>
      </div>

      {/* Payout Requests */}
      <div className={cardCls}>
        <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div className="font-display font-bold text-sm text-slate-900 flex items-center gap-2">
            <Wallet className="w-4 h-4 text-[#0B5ED7]" /> Seller Payout Requests ({filteredPayouts.length})
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(['all', 'pending', 'approved', 'paid', 'rejected'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setPayoutFilter(f)}
                className={`h-7 px-2.5 rounded-lg text-[11px] font-bold capitalize border cursor-pointer ${
                  payoutFilter === f
                    ? 'bg-[#0B5ED7] text-white border-[#0B5ED7]'
                    : 'bg-white text-slate-600 border-slate-200'
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px]">
            <thead>
              <tr>
                <th className={thCls}>Seller</th>
                <th className={thCls}>Payout Account (JazzCash / Easypaisa / Bank)</th>
                <th className={thCls}>Amount</th>
                <th className={thCls}>Status</th>
                <th className={`${thCls} text-right`}>Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredPayouts.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-xs text-slate-400">
                    No payout requests in this filter.
                  </td>
                </tr>
              ) : (
                filteredPayouts.map((po) => {
                  const accountNumberDisplay =
                    po.payoutMethod === 'jazzcash'
                      ? po.jazzcashNumber || po.ibanOrAccount
                      : po.payoutMethod === 'easypaisa'
                        ? po.easypaisaNumber || po.ibanOrAccount
                        : po.ibanOrAccount;
                  return (
                    <tr key={po.id} className="hover:bg-slate-50/70">
                      <td className={tdCls}>
                        <div className="font-bold text-slate-900">{po.sellerName}</div>
                        <div className="text-[11px] text-slate-400 font-mono">{po.id}</div>
                      </td>
                      <td className={tdCls}>
                        <div className="font-semibold text-slate-900">
                          {formatMethodLabel(po.payoutMethod)} · {po.bankName}
                        </div>
                        <div className="text-[11px] text-slate-600 font-mono">
                          {po.accountTitle} · {accountNumberDisplay}
                        </div>
                      </td>
                      <td className={`${tdCls} font-bold tabular-nums`}>{formatPkr(po.amount)}</td>
                      <td className={tdCls}>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            po.status === 'paid'
                              ? 'bg-emerald-100 text-emerald-700'
                              : po.status === 'approved'
                                ? 'bg-blue-100 text-[#0B5ED7]'
                                : po.status === 'rejected'
                                  ? 'bg-red-100 text-red-700'
                                  : 'bg-amber-100 text-amber-700'
                          }`}
                        >
                          {po.status}
                        </span>
                        {po.status === 'paid' && po.paidVia && (
                          <div className="text-[11px] text-emerald-700 font-medium mt-0.5">
                            Sent via {po.paidVia}
                          </div>
                        )}
                      </td>
                      <td className={`${tdCls} text-right whitespace-nowrap space-x-1`}>
                        {po.status === 'pending' && (
                          <button
                            type="button"
                            onClick={() => void onUpdatePayoutStatus(po, 'approved')}
                            className="h-7 px-2.5 rounded-lg bg-[#0B5ED7] text-white font-semibold cursor-pointer"
                          >
                            Approve
                          </button>
                        )}
                        {(po.status === 'pending' || po.status === 'approved') && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setPayModal({ po, paidVia: 'JazzCash' });
                                setPayRefTid(po.adminTid || '');
                                setPayProofUrl(po.proofUrl || '');
                                setPayNote(po.adminNote || '');
                              }}
                              className="h-7 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer"
                            >
                              Mark Paid (JazzCash)
                            </button>
                            {po.payoutMethod && po.payoutMethod !== 'jazzcash' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setPayModal({
                                    po,
                                    paidVia: po.payoutMethod === 'easypaisa' ? 'Easypaisa' : 'Bank Transfer',
                                  });
                                  setPayRefTid(po.adminTid || '');
                                  setPayProofUrl(po.proofUrl || '');
                                  setPayNote(po.adminNote || '');
                                }}
                                className="h-7 px-2.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-semibold cursor-pointer"
                              >
                                {po.payoutMethod === 'easypaisa' ? 'Paid (Easypaisa)' : 'Paid (Bank)'}
                              </button>
                            )}
                          </>
                        )}
                        {po.status !== 'rejected' && po.status !== 'paid' && (
                          <button
                            type="button"
                            onClick={() => void onUpdatePayoutStatus(po, 'rejected')}
                            className="h-7 px-2.5 rounded-lg bg-red-600 text-white font-semibold cursor-pointer"
                          >
                            Reject
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Seller Escrow & Saved Payout Accounts */}
      <div className={cardCls}>
        <div className="px-4 py-3 border-b border-slate-100 font-display font-bold text-sm text-slate-900">
          Seller Escrow &amp; Saved Payout Accounts ({sellerBalances.length})
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[840px]">
            <thead>
              <tr>
                <th className={thCls}>Seller Store</th>
                <th className={thCls}>Sales</th>
                <th className={thCls}>Commission</th>
                <th className={thCls}>Pending (In Transit)</th>
                <th className={thCls}>Available (Delivered)</th>
                <th className={thCls}>Paid Out</th>
                <th className={thCls}>Saved Payout Account</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sellerBalances.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-xs text-slate-400">
                    No seller balances or payout accounts recorded yet.
                  </td>
                </tr>
              ) : (
                sellerBalances.map((row) => {
                  const v = row.ver;
                  const savedJazzcash = v?.jazzcashNumber;
                  const savedEasypaisa = v?.easypaisaNumber;
                  const savedBank = v?.ibanOrAccount;
                  return (
                    <tr key={row.sellerId} className="hover:bg-slate-50/70">
                      <td className={tdCls}>
                        <div className="font-bold text-slate-900">{row.storeName}</div>
                        <div className="text-[11px] text-slate-400 font-mono">{row.sellerId}</div>
                      </td>
                      <td className={`${tdCls} tabular-nums`}>{formatPkr(row.sales)}</td>
                      <td className={`${tdCls} tabular-nums text-[#0B5ED7] font-semibold`}>
                        {formatPkr(row.commission)}
                      </td>
                      <td className={`${tdCls} tabular-nums text-amber-700 font-semibold`}>
                        {formatPkr(row.pendingEscrow)}
                      </td>
                      <td className={`${tdCls} tabular-nums text-emerald-700 font-bold`}>
                        {formatPkr(row.available)}
                      </td>
                      <td className={`${tdCls} tabular-nums`}>{formatPkr(row.paid)}</td>
                      <td className={tdCls}>
                        {!savedJazzcash && !savedEasypaisa && !savedBank ? (
                          <span className="text-[11px] text-amber-600 font-medium">
                            Not added yet in Store Settings
                          </span>
                        ) : (
                          <div className="space-y-0.5 text-[11px]">
                            {v?.payoutMethod && (
                              <div className="font-bold text-[#0B5ED7]">
                                Preferred: {formatMethodLabel(v.payoutMethod)}
                              </div>
                            )}
                            {savedJazzcash && (
                              <div className="font-mono text-slate-700">
                                JazzCash: {v?.jazzcashTitle ? `${v.jazzcashTitle} · ` : ''}
                                {savedJazzcash}
                              </div>
                            )}
                            {savedEasypaisa && (
                              <div className="font-mono text-slate-700">
                                Easypaisa: {v?.easypaisaTitle ? `${v.easypaisaTitle} · ` : ''}
                                {savedEasypaisa}
                              </div>
                            )}
                            {savedBank && (
                              <div className="font-mono text-slate-600">
                                {v?.bankName || 'Bank'}: {v?.accountTitle ? `${v.accountTitle} · ` : ''}
                                {savedBank}
                              </div>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Commission per Sale Ledger */}
      <div className={cardCls}>
        <div className="px-4 py-3 border-b border-slate-100 font-display font-bold text-sm text-slate-900">
          Commission per Sale Ledger ({sellerOrders.length})
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[800px]">
            <thead>
              <tr>
                <th className={thCls}>Order #</th>
                <th className={thCls}>Seller</th>
                <th className={thCls}>Collection</th>
                <th className={thCls}>Subtotal</th>
                <th className={thCls}>Rate</th>
                <th className={thCls}>Commission Earned</th>
                <th className={thCls}>Seller Net</th>
                <th className={thCls}>Payout Stage</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sellerOrders.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-xs text-slate-400">
                    No seller sub-orders yet.
                  </td>
                </tr>
              ) : (
                sellerOrders.map((so) => {
                  const excluded = isExcludedOrder(so.fulfillmentStatus);
                  const isDelivered = so.fulfillmentStatus === 'delivered';
                  return (
                    <tr key={so.id}>
                      <td className={`${tdCls} font-mono text-[#0B5ED7]`}>#{so.orderId}</td>
                      <td className={`${tdCls} font-semibold`}>{so.sellerName}</td>
                      <td className={tdCls}>
                        <span className="font-semibold text-slate-800">
                          {so.collectedByAdmin ? 'Admin Escrow' : (so.paymentMethod || 'cod').toUpperCase()}
                        </span>
                      </td>
                      <td className={`${tdCls} tabular-nums`}>{formatPkr(so.subtotal)}</td>
                      <td className={`${tdCls} tabular-nums`}>{so.commissionRate}%</td>
                      <td className={`${tdCls} font-bold text-[#0B5ED7] tabular-nums`}>
                        {formatPkr(so.commissionAmount)}
                      </td>
                      <td className={`${tdCls} font-semibold text-emerald-700 tabular-nums`}>
                        {formatPkr(so.sellerNetAmount)}
                      </td>
                      <td className={tdCls}>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            excluded
                              ? 'bg-red-100 text-red-700'
                              : isDelivered
                                ? 'bg-emerald-100 text-emerald-700'
                                : 'bg-amber-100 text-amber-700'
                          }`}
                        >
                          {excluded
                            ? so.fulfillmentStatus
                            : isDelivered
                              ? 'Delivered · Available'
                              : `${so.fulfillmentStatus} · Pending`}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Confirm Seller Payout Settlement Modal */}
      {payModal && (
        <div
          className="fixed inset-0 z-[60] bg-black/60 flex items-center justify-center p-4"
          onClick={() => !payBusy && setPayModal(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <h3 className="font-display font-extrabold text-base text-slate-900">
                Confirm Payout Paid ({payModal.paidVia})
              </h3>
              <button
                type="button"
                disabled={payBusy}
                onClick={() => setPayModal(null)}
                className="p-1 rounded hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs space-y-1">
              <div><strong>Seller:</strong> {payModal.po.sellerName}</div>
              <div><strong>Amount:</strong> <span className="font-bold text-emerald-700">{formatPkr(payModal.po.amount)}</span></div>
              <div><strong>Account:</strong> {payModal.po.accountTitle} · <span className="font-mono">{payModal.po.ibanOrAccount}</span></div>
            </div>
            <div className="space-y-2.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Transfer Reference / TID (Recommended)
                </label>
                <input
                  value={payRefTid}
                  onChange={(e) => setPayRefTid(e.target.value)}
                  placeholder="e.g. JC-8472910384"
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs font-mono outline-none focus:border-[#0B5ED7]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Payment Proof URL (Optional)
                </label>
                <input
                  value={payProofUrl}
                  onChange={(e) => setPayProofUrl(e.target.value)}
                  placeholder="https://... (receipt link)"
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs outline-none focus:border-[#0B5ED7]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Note (Optional)
                </label>
                <textarea
                  rows={2}
                  maxLength={400}
                  value={payNote}
                  onChange={(e) => setPayNote(e.target.value)}
                  placeholder="Optional transfer note"
                  className="w-full p-2.5 rounded-lg border border-slate-200 text-xs outline-none focus:border-[#0B5ED7]"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={payBusy}
                onClick={() => setPayModal(null)}
                className="h-9 px-4 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={payBusy}
                onClick={() => {
                  setPayBusy(true);
                  void onUpdatePayoutStatus(payModal.po, 'paid', payModal.paidVia, {
                    adminTid: payRefTid,
                    proofUrl: payProofUrl,
                    adminNote: payNote,
                  }).finally(() => {
                    setPayBusy(false);
                    setPayModal(null);
                  });
                }}
                className="h-9 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {payBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Confirm Mark Paid
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// =========================================================================
// 6. CATEGORIES & SETTINGS
// =========================================================================
export const SuperAdminCategoriesSettingsPanel: React.FC<{
  categories: Category[];
  defaultDeliveryCharge: number;
  setDefaultDeliveryCharge: (v: number) => void;
  freeShippingThreshold: number;
  setFreeShippingThreshold: (v: number) => void;
  commissionRate: number;
  setCommissionRate: (v: number) => void;
  onSaveSettings: () => Promise<void>;
  onSaveCategory: (cat: Category, isEdit: boolean) => Promise<void>;
  onDeleteCategory: (catId: string) => Promise<void>;
}> = ({
  categories: rawCategories,
  defaultDeliveryCharge,
  setDefaultDeliveryCharge,
  freeShippingThreshold,
  setFreeShippingThreshold,
  commissionRate,
  setCommissionRate,
  onSaveSettings,
  onSaveCategory,
  onDeleteCategory,
}) => {
  const categories = useMemo(() => safeArray<Category>(rawCategories), [rawCategories]);
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [catName, setCatName] = useState('');
  const [catSlug, setCatSlug] = useState('');
  const [catIcon, setCatIcon] = useState('Package');
  const [catSortOrder, setCatSortOrder] = useState('1');
  const [catSubcategories, setCatSubcategories] = useState('');
  const [catActive, setCatActive] = useState(true);
  const [savingCat, setSavingCat] = useState(false);

  const resetCatForm = () => {
    setEditingCatId(null);
    setCatName('');
    setCatSlug('');
    setCatIcon('Package');
    setCatSortOrder(String(categories.length + 1));
    setCatSubcategories('');
    setCatActive(true);
  };

  const handleCatSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim()) return;
    setSavingCat(true);
    try {
      const slug =
        (catSlug.trim() || catName.trim())
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/(^-|-$)/g, '') || `cat-${Date.now()}`;
      const payload: Category = {
        id: editingCatId || slug,
        name: catName.trim(),
        slug,
        iconName: catIcon,
        sortOrder: Number(catSortOrder) || categories.length + 1,
        active: catActive,
        subcategories: catSubcategories
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      };
      await onSaveCategory(payload, Boolean(editingCatId));
      resetCatForm();
    } finally {
      setSavingCat(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display font-bold text-xl text-slate-900">
          Categories &amp; Marketplace Settings
        </h2>
        <p className="text-xs text-slate-500">
          Add, edit, or delete marketplace categories and configure delivery charges and commission %.
        </p>
      </div>

      {/* Platform Delivery & Commission Settings */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
        <div className="font-display font-bold text-sm text-slate-900 flex items-center gap-2">
          <Truck className="w-4 h-4 text-[#0B5ED7]" /> Delivery Charges &amp; Commission Settings
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Default Delivery Charge (Rs)
            </label>
            <input
              type="number"
              min={0}
              value={defaultDeliveryCharge}
              onChange={(e) => setDefaultDeliveryCharge(Number(e.target.value))}
              className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm outline-none focus:border-[#0B5ED7]"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Free Shipping Above (Rs)
            </label>
            <input
              type="number"
              min={0}
              value={freeShippingThreshold}
              onChange={(e) => setFreeShippingThreshold(Number(e.target.value))}
              className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm outline-none focus:border-[#0B5ED7]"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Commission Rate (%)
            </label>
            <input
              type="number"
              min={0}
              max={50}
              value={commissionRate}
              onChange={(e) => setCommissionRate(Number(e.target.value))}
              className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm outline-none focus:border-[#0B5ED7]"
            />
          </div>
        </div>
        <button
          type="button"
          onClick={() => void onSaveSettings()}
          className="h-9 px-5 rounded-lg bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-xs font-semibold cursor-pointer"
        >
          Save Delivery &amp; Commission Settings
        </button>
      </div>

      {/* Category Add / Edit Form */}
      <form
        onSubmit={handleCatSubmit}
        className="bg-white rounded-xl border border-slate-200 p-5 space-y-3"
      >
        <div className="flex items-center justify-between">
          <div className="font-display font-bold text-sm text-slate-900 flex items-center gap-2">
            <FolderTree className="w-4 h-4 text-[#0B5ED7]" />
            {editingCatId ? 'Edit Category' : 'Add New Category'}
          </div>
          {editingCatId && (
            <button
              type="button"
              onClick={resetCatForm}
              className="text-xs font-semibold text-slate-500 hover:text-slate-900 cursor-pointer"
            >
              Cancel Edit
            </button>
          )}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
          <input
            required
            value={catName}
            onChange={(e) => setCatName(e.target.value)}
            placeholder="Category Name *"
            className="h-9 px-3 rounded-lg border border-slate-200 outline-none focus:border-[#0B5ED7]"
          />
          <input
            value={catSlug}
            onChange={(e) => setCatSlug(e.target.value)}
            placeholder="Slug (auto if blank)"
            className="h-9 px-3 rounded-lg border border-slate-200 outline-none focus:border-[#0B5ED7]"
          />
          <select
            value={catIcon}
            onChange={(e) => setCatIcon(e.target.value)}
            className="h-9 px-3 rounded-lg border border-slate-200 bg-white outline-none focus:border-[#0B5ED7]"
          >
            {[
              'Smartphone',
              'Shirt',
              'Home',
              'Sparkles',
              'Dumbbell',
              'ShoppingBag',
              'BookOpen',
              'Car',
              'HeartPulse',
              'Package',
            ].map((icon) => (
              <option key={icon} value={icon}>
                {icon}
              </option>
            ))}
          </select>
          <input
            type="number"
            value={catSortOrder}
            onChange={(e) => setCatSortOrder(e.target.value)}
            placeholder="Order #"
            className="h-9 px-3 rounded-lg border border-slate-200 outline-none focus:border-[#0B5ED7]"
          />
          <label className="h-9 px-3 rounded-lg border border-slate-200 flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={catActive}
              onChange={(e) => setCatActive(e.target.checked)}
            />
            <span className="font-semibold text-slate-700">Active</span>
          </label>
          <input
            value={catSubcategories}
            onChange={(e) => setCatSubcategories(e.target.value)}
            placeholder="Subcategories (comma separated)"
            className="sm:col-span-2 lg:col-span-4 h-9 px-3 rounded-lg border border-slate-200 outline-none focus:border-[#0B5ED7]"
          />
          <button
            type="submit"
            disabled={savingCat}
            className="h-9 px-4 rounded-lg bg-[#0B5ED7] hover:bg-[#094BB0] text-white font-semibold cursor-pointer inline-flex items-center justify-center gap-1 disabled:opacity-60"
          >
            <Plus className="w-3.5 h-3.5" />
            {savingCat ? 'Saving...' : editingCatId ? 'Update Category' : 'Add Category'}
          </button>
        </div>
      </form>

      {/* Categories Table */}
      <div className={cardCls}>
        <div className="px-4 py-3 border-b border-slate-100 font-display font-bold text-sm text-slate-900">
          All Categories ({categories.length})
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px]">
            <thead>
              <tr>
                <th className={thCls}>Order</th>
                <th className={thCls}>Category Name</th>
                <th className={thCls}>Slug / Icon</th>
                <th className={thCls}>Subcategories</th>
                <th className={thCls}>Status</th>
                <th className={`${thCls} text-right`}>Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {categories.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-xs text-slate-400">
                    No items yet
                  </td>
                </tr>
              ) : (
                categories
                  .slice()
                  .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0))
                  .map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50/70">
                      <td className={`${tdCls} tabular-nums`}>{c.sortOrder}</td>
                      <td className={`${tdCls} font-bold text-slate-900`}>{c.name}</td>
                      <td className={`${tdCls} font-mono text-[11px]`}>
                        {c.slug} · {c.iconName}
                      </td>
                      <td className={tdCls}>
                        {safeArray<string>(c.subcategories).slice(0, 3).join(', ') || '—'}
                      </td>
                      <td className={tdCls}>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            c.active !== false
                              ? 'bg-emerald-100 text-emerald-700'
                              : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          {c.active !== false ? 'Active' : 'Hidden'}
                        </span>
                      </td>
                      <td className={`${tdCls} text-right whitespace-nowrap space-x-1`}>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCatId(c.id);
                            setCatName(c.name);
                            setCatSlug(c.slug);
                            setCatIcon(c.iconName || 'Package');
                            setCatSortOrder(String(c.sortOrder ?? 1));
                            setCatSubcategories(safeArray<string>(c.subcategories).join(', '));
                            setCatActive(c.active !== false);
                          }}
                          className="p-1.5 rounded text-[#0B5ED7] hover:bg-blue-50 cursor-pointer"
                          aria-label="Edit category"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void onDeleteCategory(c.id)}
                          className="p-1.5 rounded text-red-600 hover:bg-red-50 cursor-pointer"
                          aria-label="Delete category"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

// =========================================================================
// 7. ANALYTICS SYSTEM (DAILY SALES, ORDERS PER DAY, TOP PRODUCTS, TOP SELLERS)
// =========================================================================
export const SuperAdminAnalyticsPanel: React.FC<{
  orders: MarketplaceOrder[];
  sellerOrders: SellerOrder[];
  products: Product[];
  sellers: SellerStore[];
}> = ({ orders: rawOrders, sellerOrders: rawSellerOrders, products: rawProducts, sellers: rawSellers }) => {
  const orders = useMemo(() => safeArray<MarketplaceOrder>(rawOrders), [rawOrders]);
  const sellerOrders = useMemo(() => safeArray<SellerOrder>(rawSellerOrders), [rawSellerOrders]);
  const products = useMemo(() => safeArray<Product>(rawProducts), [rawProducts]);
  const sellers = useMemo(() => safeArray<SellerStore>(rawSellers), [rawSellers]);
  const dailySeries = useMemo(() => {
    const days: Array<{ key: string; label: string; sales: number; orders: number }> = [];
    const map = new Map<string, { key: string; label: string; sales: number; orders: number }>();
    for (let i = 13; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      const entry = { key, label, sales: 0, orders: 0 };
      days.push(entry);
      map.set(key, entry);
    }
    for (const o of orders) {
      if (o.orderStatus === 'cancelled') continue;
      const key = (o.createdAt || '').slice(0, 10);
      const entry = map.get(key);
      if (entry) {
        entry.sales += Number(o.grandTotal) || 0;
        entry.orders += 1;
      }
    }
    return days;
  }, [orders]);

  const topProducts = useMemo(() => {
    const stats = new Map<string, { id: string; title: string; sellerName: string; units: number; revenue: number }>();
    for (const o of orders) {
      if (o.orderStatus === 'cancelled') continue;
      for (const item of o.items || []) {
        const cur = stats.get(item.productId) || {
          id: item.productId,
          title: item.title,
          sellerName: item.sellerName,
          units: 0,
          revenue: 0,
        };
        cur.units += Number(item.quantity) || 1;
        cur.revenue += (Number(item.price) || 0) * (Number(item.quantity) || 1);
        stats.set(item.productId, cur);
      }
    }
    if (stats.size > 0) {
      return Array.from(stats.values()).sort((a, b) => b.revenue - a.revenue).slice(0, 8);
    }
    return products
      .filter((p) => p.status === 'active')
      .slice(0, 8)
      .map((p) => ({
        id: p.id,
        title: p.title,
        sellerName: p.sellerName,
        units: 0,
        revenue: p.price,
      }));
  }, [orders, products]);

  const topSellers = useMemo(() => {
    const stats = new Map<string, { sellerId: string; sellerName: string; orders: number; sales: number; commission: number }>();
    for (const so of sellerOrders) {
      const cur = stats.get(so.sellerId) || {
        sellerId: so.sellerId,
        sellerName: so.sellerName,
        orders: 0,
        sales: 0,
        commission: 0,
      };
      cur.orders += 1;
      cur.sales += Number(so.subtotal) || 0;
      cur.commission += Number(so.commissionAmount) || 0;
      stats.set(so.sellerId, cur);
    }
    if (stats.size > 0) {
      return Array.from(stats.values()).sort((a, b) => b.sales - a.sales).slice(0, 8);
    }
    return sellers
      .filter((s) => s.status === 'approved')
      .slice(0, 8)
      .map((s) => ({
        sellerId: s.sellerId,
        sellerName: s.storeName,
        orders: 0,
        sales: s.totalSales || 0,
        commission: 0,
      }));
  }, [sellerOrders, sellers]);

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display font-bold text-xl text-slate-900">
          Analytics System
        </h2>
        <p className="text-xs text-slate-500">
          14-day daily sales &amp; orders trends alongside top performing products and verified sellers.
        </p>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <h3 className="font-display font-bold text-sm text-slate-900 mb-4">
            Daily Sales Chart (Last 14 Days · Rs)
          </h3>
          <div className="h-64 min-w-0">
            <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={240}>
              <LineChart data={dailySeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Line type="monotone" dataKey="sales" stroke="#0B5ED7" strokeWidth={2.5} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <h3 className="font-display font-bold text-sm text-slate-900 mb-4">
            Orders per Day (Last 14 Days)
          </h3>
          <div className="h-64 min-w-0">
            <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={240}>
              <BarChart data={dailySeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="orders" fill="#0B5ED7" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Top Products & Top Sellers */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className={cardCls}>
          <div className="px-4 py-3 border-b border-slate-100 font-display font-bold text-sm text-slate-900 flex items-center gap-2">
            <Package className="w-4 h-4 text-[#0B5ED7]" /> Top Products
          </div>
          <div className="divide-y divide-slate-100">
            {topProducts.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">No product analytics yet.</div>
            ) : (
              topProducts.map((p, idx) => (
                <div key={p.id} className="px-4 py-3 flex items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-6 h-6 rounded-md bg-blue-50 text-[#0B5ED7] font-bold flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 truncate">{p.title}</div>
                      <div className="text-[11px] text-slate-400 truncate">{p.sellerName}</div>
                    </div>
                  </div>
                  <div className="text-right shrink-0 tabular-nums">
                    <div className="font-bold text-slate-900">{formatPkr(p.revenue)}</div>
                    <div className="text-[11px] text-slate-400">{p.units} sold</div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className={cardCls}>
          <div className="px-4 py-3 border-b border-slate-100 font-display font-bold text-sm text-slate-900 flex items-center gap-2">
            <Users className="w-4 h-4 text-emerald-600" /> Top Sellers
          </div>
          <div className="divide-y divide-slate-100">
            {topSellers.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">No seller analytics yet.</div>
            ) : (
              topSellers.map((s, idx) => (
                <div key={s.sellerId} className="px-4 py-3 flex items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-6 h-6 rounded-md bg-emerald-50 text-emerald-700 font-bold flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 truncate">{s.sellerName}</div>
                      <div className="text-[11px] text-slate-400">{s.orders} orders</div>
                    </div>
                  </div>
                  <div className="text-right shrink-0 tabular-nums">
                    <div className="font-bold text-slate-900">{formatPkr(s.sales)}</div>
                    <div className="text-[11px] text-[#0B5ED7]">
                      Comm: {formatPkr(s.commission)}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
