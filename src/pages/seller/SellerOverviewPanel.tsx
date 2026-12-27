import React, { useId } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Clock,
  DollarSign,
  Megaphone,
  MessageSquare,
  Package,
  Plus,
  RotateCcw,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Star,
  Store,
  TrendingDown,
  TrendingUp,
  Trophy,
  Wallet,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatPrice } from '../../data/catalog';
import { getOrderStatusLabel } from '../../lib/orderTracking';
import { getMainProductImage } from '../../lib/productImages';
import { CurrencyCode, Product, SellerOrder } from '../../types/marketplace';
import { safeArray } from '../../lib/safeArrays';
import {
  AccountHealthMetrics,
  DATE_FILTER_OPTIONS,
  DateFilterPreset,
  OrderFilter,
  ProductStockFilter,
  SalesChartPoint,
  SellerTab,
  TopSellingProductEntry,
  formatLastLogin,
  getGreetingPhrase,
} from './sellerUtils';

interface SparklineProps {
  points: number[];
  stroke: string;
  fill: string;
  height?: number;
}

export const MiniSparkline: React.FC<SparklineProps> = ({
  points,
  stroke,
  fill,
  height = 28,
}) => {
  const gradId = useId().replace(/:/g, '');
  const safePts = safeArray<number>(points);
  const safe = safePts.length >= 2 ? safePts : [0, 0];
  const max = Math.max(...safe, 1);
  const w = 84;
  const h = height;
  const padY = 4;
  const innerH = h - padY * 2;
  const coords = safe.map((v, idx) => {
    const x = (idx / (safe.length - 1)) * w;
    const y = h - padY - (v / max) * innerH;
    return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)) };
  });
  const linePath = coords
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`)
    .join(' ');
  const areaPath = `${linePath} L ${w} ${h} L 0 ${h} Z`;

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className="w-[68px] sm:w-[80px] h-7 shrink-0 overflow-visible"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={fill} stopOpacity={0.28} />
          <stop offset="100%" stopColor={fill} stopOpacity={0.02} />
        </linearGradient>
      </defs>
      <path d={areaPath} fill={`url(#${gradId})`} />
      <path
        d={linePath}
        fill="none"
        stroke={stroke}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
};

interface SellerOverviewPanelProps {
  loading: boolean;
  dataError: string | null;
  onRetryData: () => void;
  effectiveStoreName: string;
  storeLogoUrl?: string;
  lastLoginAt?: string;
  currency: CurrencyCode;
  dateFilter: DateFilterPreset;
  onChangeDateFilter: (next: DateFilterPreset) => void;
  customStartDate: string;
  customEndDate: string;
  onChangeCustomStart: (val: string) => void;
  onChangeCustomEnd: (val: string) => void;
  dateRangeLabel: string;
  filteredTotalSales: number;
  filteredNetEarnings: number;
  filteredTotalOrders: number;
  filteredUnitsSold: number;
  pendingOrdersCount: number;
  lowStockCount: number;
  returnRequestsCount: number;
  storeRating: number;
  storeReviewCount: number;
  salesDeltaPct: number | null;
  earningsDeltaPct: number | null;
  ordersDeltaPct: number | null;
  unitsDeltaPct: number | null;
  salesSparkline: number[];
  earningsSparkline: number[];
  ordersSparkline: number[];
  pendingSparkline: number[];
  unitsSparkline: number[];
  lowStockSparkline: number[];
  returnsSparkline: number[];
  salesSeries: SalesChartPoint[];
  accountHealth: AccountHealthMetrics;
  unansweredMessagesCount: number;
  pendingPayoutRequestsCount: number;
  recentOrders: SellerOrder[];
  topSellingProducts: TopSellingProductEntry[];
  allProducts: Product[];
  onNavigateTab: (tab: SellerTab) => void;
  onSelectOrderFilter: (filter: OrderFilter) => void;
  onSelectProductFilter: (filter: ProductStockFilter) => void;
  onOpenOrderDetail: (order: SellerOrder) => void;
  onEditProduct: (product: Product) => void;
}

export const SellerOverviewPanel: React.FC<SellerOverviewPanelProps> = ({
  loading,
  dataError,
  onRetryData,
  effectiveStoreName,
  storeLogoUrl,
  lastLoginAt,
  currency,
  dateFilter,
  onChangeDateFilter,
  customStartDate,
  customEndDate,
  onChangeCustomStart,
  onChangeCustomEnd,
  dateRangeLabel,
  filteredTotalSales,
  filteredNetEarnings,
  filteredTotalOrders,
  filteredUnitsSold,
  pendingOrdersCount,
  lowStockCount,
  returnRequestsCount,
  storeRating,
  storeReviewCount,
  salesDeltaPct,
  earningsDeltaPct,
  ordersDeltaPct,
  unitsDeltaPct,
  salesSparkline,
  earningsSparkline,
  ordersSparkline,
  pendingSparkline,
  unitsSparkline,
  lowStockSparkline,
  returnsSparkline,
  salesSeries,
  accountHealth,
  unansweredMessagesCount,
  pendingPayoutRequestsCount,
  recentOrders,
  topSellingProducts,
  onNavigateTab,
  onSelectOrderFilter,
  onSelectProductFilter,
  onOpenOrderDetail,
  onEditProduct,
}) => {
  const greeting = getGreetingPhrase();
  const lastLoginText = formatLastLogin(lastLoginAt);
  const totalActionTasks =
    pendingOrdersCount +
    lowStockCount +
    returnRequestsCount +
    unansweredMessagesCount +
    pendingPayoutRequestsCount;

  const renderTrend = (delta: number | null, fallbackText?: string) => {
    if (delta === null) {
      return (
        <span className="text-[11px] font-medium text-[#758197] truncate">
          {fallbackText || 'No prior period'}
        </span>
      );
    }
    const positive = delta >= 0;
    return (
      <span
        className={`inline-flex items-center gap-0.5 text-[11px] font-bold tabular-nums ${
          positive ? 'text-[#12B981]' : 'text-[#EF4444]'
        }`}
      >
        {positive ? (
          <TrendingUp className="w-3 h-3 shrink-0" />
        ) : (
          <TrendingDown className="w-3 h-3 shrink-0" />
        )}
        {positive ? '+' : ''}
        {delta}%
      </span>
    );
  };

  if (loading) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading seller overview">
        <div className="h-14 rounded-2xl bg-white border border-[#E5EAF2] animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div
              key={idx}
              className="h-28 rounded-2xl bg-white border border-[#E5EAF2] animate-pulse"
            />
          ))}
        </div>
        <div className="grid grid-cols-1 xl:grid-cols-[1.65fr_1fr] gap-4">
          <div className="h-72 rounded-2xl bg-white border border-[#E5EAF2] animate-pulse" />
          <div className="h-72 rounded-2xl bg-white border border-[#E5EAF2] animate-pulse" />
        </div>
      </div>
    );
  }

  const kpiCards = [
    {
      id: 'sales',
      title: 'Total Sales',
      value: formatPrice(filteredTotalSales, currency),
      icon: ShoppingCart,
      iconBg: 'bg-blue-50 text-[#0964D8]',
      sparkStroke: '#0964D8',
      sparkFill: '#0964D8',
      points: salesSparkline,
      footer: renderTrend(salesDeltaPct, `${dateRangeLabel}`),
      onClick: () => onNavigateTab('analytics'),
    },
    {
      id: 'earnings',
      title: 'Net Earnings',
      value: formatPrice(filteredNetEarnings, currency),
      icon: Wallet,
      iconBg: 'bg-indigo-50 text-indigo-600',
      sparkStroke: '#6366F1',
      sparkFill: '#6366F1',
      points: earningsSparkline,
      footer: renderTrend(earningsDeltaPct, 'After fee'),
      onClick: () => onNavigateTab('payouts'),
    },
    {
      id: 'orders',
      title: 'Total Orders',
      value: String(filteredTotalOrders),
      icon: ShoppingBag,
      iconBg: 'bg-emerald-50 text-[#12B981]',
      sparkStroke: '#12B981',
      sparkFill: '#12B981',
      points: ordersSparkline,
      footer: renderTrend(ordersDeltaPct, `${dateRangeLabel}`),
      onClick: () => {
        onSelectOrderFilter('all');
        onNavigateTab('orders');
      },
    },
    {
      id: 'pending',
      title: 'Pending Orders',
      value: String(pendingOrdersCount),
      icon: Clock,
      iconBg: 'bg-amber-50 text-[#F59E0B]',
      sparkStroke: '#F59E0B',
      sparkFill: '#F59E0B',
      points: pendingSparkline,
      footer: (
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0964D8]">
          View Details <ArrowRight className="w-3 h-3" />
        </span>
      ),
      onClick: () => {
        onSelectOrderFilter('pending');
        onNavigateTab('orders');
      },
    },
    {
      id: 'units',
      title: 'Units Sold',
      value: String(filteredUnitsSold),
      icon: Package,
      iconBg: 'bg-amber-50 text-amber-600',
      sparkStroke: '#06B6D4',
      sparkFill: '#06B6D4',
      points: unitsSparkline,
      footer: renderTrend(unitsDeltaPct, `${dateRangeLabel}`),
      onClick: () => onNavigateTab('analytics'),
    },
    {
      id: 'low-stock',
      title: 'Low Stock Products',
      shortMobileTitle: 'Low Stock',
      value: String(lowStockCount),
      icon: AlertTriangle,
      iconBg: 'bg-red-50 text-[#EF4444]',
      sparkStroke: '#EF4444',
      sparkFill: '#EF4444',
      points: lowStockSparkline,
      footer: (
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0964D8]">
          View Alert <ArrowRight className="w-3 h-3" />
        </span>
      ),
      onClick: () => {
        onSelectProductFilter('low_stock');
        onNavigateTab('inventory');
      },
    },
    {
      id: 'returns',
      title: 'Return Requests',
      value: String(returnRequestsCount),
      icon: RotateCcw,
      iconBg: 'bg-purple-50 text-purple-600',
      sparkStroke: '#8B5CF6',
      sparkFill: '#8B5CF6',
      points: returnsSparkline,
      footer: (
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0964D8]">
          View Returns <ArrowRight className="w-3 h-3" />
        </span>
      ),
      onClick: () => onNavigateTab('returns'),
    },
    {
      id: 'rating',
      title: 'Store Rating',
      value: storeReviewCount > 0 && storeRating > 0 ? `${storeRating.toFixed(1)} / 5` : 'No rating',
      icon: Star,
      iconBg: 'bg-yellow-50 text-amber-500',
      sparkStroke: '#F59E0B',
      sparkFill: '#F59E0B',
      points: storeReviewCount > 0 ? [4, 4.2, 4.5, 4.4, 4.7, 4.8, storeRating || 4.8] : [0, 0, 0, 0, 0, 0, 0],
      footer: (
        <span className="text-[11px] font-semibold text-[#12B981]">
          {storeReviewCount > 0 ? `${storeReviewCount} review${storeReviewCount === 1 ? '' : 's'}` : '0 reviews yet'}
        </span>
      ),
      onClick: () => onNavigateTab('reviews'),
    },
  ];

  const getOrderBadgeClass = (status: SellerOrder['fulfillmentStatus']) => {
    switch (status) {
      case 'delivered':
        return 'bg-emerald-50 text-[#12B981] border-emerald-200';
      case 'shipped':
      case 'out_for_delivery':
        return 'bg-blue-50 text-[#0964D8] border-blue-200';
      case 'cancelled':
      case 'refunded':
      case 'return_requested':
        return 'bg-red-50 text-[#EF4444] border-red-200';
      default:
        return 'bg-amber-50 text-[#F59E0B] border-amber-200';
    }
  };

  const recentOrderBadgeLabel = (status: SellerOrder['fulfillmentStatus']) => {
    if (status === 'pending' || status === 'placed' || status === 'confirmed' || status === 'packed') {
      return 'Processing';
    }
    return getOrderStatusLabel(status);
  };

  const healthColor =
    accountHealth.statusTone === 'emerald'
      ? {
          badge: 'bg-emerald-50 text-[#12B981] border-emerald-200',
          bar: 'bg-[#12B981]',
          icon: 'text-[#12B981]',
        }
      : accountHealth.statusTone === 'amber'
        ? {
            badge: 'bg-amber-50 text-[#F59E0B] border-amber-200',
            bar: 'bg-[#F59E0B]',
            icon: 'text-[#F59E0B]',
          }
        : {
            badge: 'bg-red-50 text-[#EF4444] border-red-200',
            bar: 'bg-[#EF4444]',
            icon: 'text-[#EF4444]',
          };

  const actionRows = [
    {
      label: 'New orders to process',
      count: pendingOrdersCount,
      icon: ShoppingBag,
      iconCls: 'bg-amber-50 text-[#F59E0B]',
      badgeCls: 'bg-amber-100 text-amber-800',
      onClick: () => {
        onSelectOrderFilter('pending');
        onNavigateTab('orders');
      },
    },
    {
      label: 'Products running low on stock',
      count: lowStockCount,
      icon: AlertTriangle,
      iconCls: 'bg-orange-50 text-orange-600',
      badgeCls: 'bg-orange-100 text-orange-800',
      onClick: () => {
        onSelectProductFilter('low_stock');
        onNavigateTab('inventory');
      },
    },
    {
      label: 'Return requests',
      count: returnRequestsCount,
      icon: RotateCcw,
      iconCls: 'bg-red-50 text-[#EF4444]',
      badgeCls: 'bg-red-100 text-red-700',
      onClick: () => onNavigateTab('returns'),
    },
    {
      label: 'Unanswered customer messages',
      count: unansweredMessagesCount,
      icon: MessageSquare,
      iconCls: 'bg-blue-50 text-[#0964D8]',
      badgeCls: 'bg-blue-100 text-[#0964D8]',
      onClick: () => onNavigateTab('messages'),
    },
    {
      label: 'Payout request pending approval',
      count: pendingPayoutRequestsCount,
      icon: DollarSign,
      iconCls: 'bg-emerald-50 text-[#12B981]',
      badgeCls: 'bg-emerald-100 text-emerald-700',
      onClick: () => onNavigateTab('payout-history'),
    },
  ];

  const renderTopSellingCard = (extraClass = '') => (
    <div
      className={`bg-white dark:bg-slate-900 rounded-2xl border border-[#E5EAF2] dark:border-slate-800 p-4 sm:p-5 flex flex-col justify-between shadow-2xs ${extraClass}`}
    >
      <div>
        <div className="flex items-center justify-between gap-2 mb-3">
          <h2 className="font-display font-bold text-sm sm:text-base text-[#17233B] flex items-center gap-2">
            <Trophy className="w-4 h-4 text-[#F59E0B] shrink-0" />
            <span>Top Selling Products</span>
          </h2>
          <button
            type="button"
            onClick={() => onNavigateTab('products')}
            className="text-xs font-semibold text-[#0964D8] hover:underline inline-flex items-center gap-1 cursor-pointer shrink-0"
          >
            View All <ArrowRight className="w-3 h-3" />
          </button>
        </div>

        {safeArray(topSellingProducts).length === 0 ? (
          <div className="py-8 text-center text-xs text-[#758197]">
            No product sales recorded in {dateRangeLabel.toLowerCase()}. Share your store or promote a listing to drive orders.
          </div>
        ) : (
          <div className="divide-y divide-[#E5EAF2] dark:divide-slate-800">
            {safeArray(topSellingProducts).slice(0, 3).map((item) => {
              const fallbackImg = item.product ? getMainProductImage(item.product) : item.imageUrl;
              return (
                <button
                  key={item.productId}
                  type="button"
                  onClick={() => {
                    if (item.product) {
                      onEditProduct(item.product);
                    } else {
                      onNavigateTab('products');
                    }
                  }}
                  className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 rounded-lg px-1 -mx-1 cursor-pointer transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {fallbackImg ? (
                      <img
                        src={fallbackImg}
                        alt={item.title}
                        className="w-11 h-11 rounded-xl object-cover border border-[#E5EAF2] shrink-0"
                      />
                    ) : (
                      <div className="w-11 h-11 rounded-xl bg-slate-100 border border-[#E5EAF2] flex items-center justify-center shrink-0">
                        <Package className="w-4 h-4 text-[#758197]" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-bold text-[#17233B] truncate">
                        {item.title}
                      </div>
                      <div className="text-[11px] text-[#758197] tabular-nums">
                        Sales: {item.unitsSold}
                      </div>
                    </div>
                  </div>
                  <MiniSparkline
                    points={item.sparkline}
                    stroke="#0964D8"
                    fill="#0964D8"
                    height={26}
                  />
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="space-y-4 sm:space-y-5">
      {dataError && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 flex items-center justify-between gap-3 text-xs text-red-800"
        >
          <span>{dataError}</span>
          <button
            type="button"
            onClick={onRetryData}
            className="h-8 px-3 rounded-lg bg-red-600 text-white font-semibold cursor-pointer shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* MOBILE STORE PROFILE CARD (Matches Mobile Reference) */}
      <button
        type="button"
        onClick={() => onNavigateTab('settings')}
        className="lg:hidden w-full bg-white dark:bg-slate-900 rounded-2xl border border-[#E5EAF2] dark:border-slate-800 p-3.5 flex items-center justify-between gap-3 shadow-2xs cursor-pointer text-left"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-full bg-[#0964D8] text-white flex items-center justify-center overflow-hidden shrink-0 shadow-xs">
            {storeLogoUrl ? (
              <img src={storeLogoUrl} alt={effectiveStoreName} className="w-full h-full object-cover" />
            ) : (
              <Store className="w-5 h-5" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="font-display font-extrabold text-sm text-[#17233B] truncate">
                {effectiveStoreName}
              </span>
              <CheckCircle2 className="w-4 h-4 text-[#0964D8] shrink-0" />
            </div>
            <div className="text-xs font-semibold text-[#12B981]">Verified Seller</div>
          </div>
        </div>
        <ChevronRight className="w-5 h-5 text-[#758197] shrink-0" />
      </button>

      {/* MOBILE GREETING BANNER (Matches Mobile Reference) */}
      <div className="lg:hidden rounded-2xl bg-gradient-to-r from-[#EFF5FF] to-[#E4EEFF] dark:from-slate-800 dark:to-slate-800/80 border border-blue-100 dark:border-slate-700 p-3.5 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h1 className="font-display font-extrabold text-sm sm:text-base text-[#17233B] truncate">
            {greeting}, {effectiveStoreName} 👋
          </h1>
          <p className="text-[11px] sm:text-xs text-[#758197] mt-0.5">
            Here&apos;s your business performance at a glance.
          </p>
        </div>
        <BarChart3 className="w-7 h-7 text-[#0964D8]/60 shrink-0" aria-hidden="true" />
      </div>

      {/* DESKTOP GREETING & STATUS BAR (Matches Desktop Reference) */}
      <div className="hidden lg:flex items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-display font-extrabold text-2xl text-[#17233B] tracking-tight truncate">
            {greeting}, {effectiveStoreName} 👋
          </h1>
          <p className="text-xs text-[#758197] mt-0.5">
            Here&apos;s your business performance at a glance.
          </p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-50 border border-emerald-200 text-xs font-bold text-[#12B981]">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            Account Active
          </span>
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-[#E5EAF2] text-xs font-medium text-[#758197]">
            <Clock className="w-3.5 h-3.5 shrink-0" />
            Last Login: {lastLoginText}
          </span>
        </div>
      </div>

      {/* 8 KPI CARDS GRID (4 Columns Desktop, 2 Columns Tablet & Mobile) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.id}
              type="button"
              onClick={card.onClick}
              className="bg-white dark:bg-slate-900 rounded-2xl border border-[#E5EAF2] dark:border-slate-800 p-3 sm:p-4 text-left hover:border-[#0964D8]/50 hover:shadow-sm transition-all cursor-pointer flex flex-col justify-between gap-2.5 min-w-0 shadow-2xs"
            >
              <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                <div
                  className={`w-8 h-8 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center shrink-0 ${card.iconBg}`}
                >
                  <Icon className="w-4 h-4 sm:w-5 sm:h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] sm:text-xs font-medium text-[#758197] truncate">
                    <span className="sm:hidden">{card.shortMobileTitle || card.title}</span>
                    <span className="hidden sm:inline">{card.title}</span>
                  </div>
                  <div className="font-display font-extrabold text-sm sm:text-lg text-[#17233B] tabular-nums truncate mt-0.5">
                    {card.value}
                  </div>
                </div>
              </div>
              <div className="flex items-end justify-between gap-2 pt-0.5">
                <div className="min-w-0">{card.footer}</div>
                <MiniSparkline
                  points={card.points}
                  stroke={card.sparkStroke}
                  fill={card.sparkFill}
                />
              </div>
            </button>
          );
        })}
      </div>

      {/* DESKTOP DATE FILTER BUTTONS */}
      <div className="hidden lg:flex flex-wrap items-center gap-2">
        {DATE_FILTER_OPTIONS.map((opt) => {
          const active = dateFilter === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => onChangeDateFilter(opt.id)}
              className={`h-8 px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 border transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-[#0964D8] text-white border-[#0964D8] shadow-xs'
                  : 'bg-white text-[#758197] border-[#E5EAF2] hover:text-[#17233B] hover:border-slate-300'
              }`}
            >
              {opt.id === 'custom' && <Calendar className="w-3.5 h-3.5" />}
              {opt.label}
            </button>
          );
        })}
      </div>

      {dateFilter === 'custom' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-[#E5EAF2] p-3 flex flex-wrap items-center gap-3 text-xs">
          <span className="font-semibold text-[#17233B]">Custom Date Range:</span>
          <label className="inline-flex items-center gap-1.5 text-[#758197]">
            From
            <input
              type="date"
              value={customStartDate}
              onChange={(e) => onChangeCustomStart(e.target.value)}
              className="h-8 px-2.5 rounded-lg border border-[#E5EAF2] text-xs text-[#17233B]"
            />
          </label>
          <label className="inline-flex items-center gap-1.5 text-[#758197]">
            To
            <input
              type="date"
              value={customEndDate}
              onChange={(e) => onChangeCustomEnd(e.target.value)}
              className="h-8 px-2.5 rounded-lg border border-[#E5EAF2] text-xs text-[#17233B]"
            />
          </label>
        </div>
      )}

      {/* SALES PERFORMANCE + ACCOUNT HEALTH (Side-by-side Desktop, Stacked Mobile) */}
      <div className="grid grid-cols-1 xl:grid-cols-[1.65fr_1fr] gap-4 items-stretch">
        {/* Sales Performance Card */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-[#E5EAF2] dark:border-slate-800 p-4 sm:p-5 flex flex-col justify-between shadow-2xs min-w-0">
          <div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <h2 className="font-display font-bold text-sm sm:text-base text-[#17233B] flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-[#0964D8] shrink-0" />
                <span>Sales Performance</span>
              </h2>

              {/* Desktop View Report CTA */}
              <button
                type="button"
                onClick={() => onNavigateTab('analytics')}
                className="hidden lg:inline-flex h-8 px-3 rounded-lg border border-[#E5EAF2] hover:border-[#0964D8] text-xs font-semibold text-[#0964D8] items-center gap-1 cursor-pointer shrink-0"
              >
                View Detailed Report <ArrowRight className="w-3.5 h-3.5" />
              </button>

              {/* Mobile Date Dropdown */}
              <select
                aria-label="Select sales date range"
                value={dateFilter}
                onChange={(e) => onChangeDateFilter(e.target.value as DateFilterPreset)}
                className="lg:hidden h-8 px-2.5 rounded-lg border border-[#E5EAF2] bg-slate-50 text-xs font-semibold text-[#0964D8] outline-none"
              >
                {DATE_FILTER_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-display font-extrabold text-xl sm:text-2xl text-[#17233B] tabular-nums">
                    {formatPrice(filteredTotalSales, currency)}
                  </span>
                  {salesDeltaPct !== null && (
                    <span
                      className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-xs font-bold tabular-nums ${
                        salesDeltaPct >= 0
                          ? 'bg-emerald-50 text-[#12B981]'
                          : 'bg-red-50 text-[#EF4444]'
                      }`}
                    >
                      {salesDeltaPct >= 0 ? '↑' : '↓'} {Math.abs(salesDeltaPct)}%
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-[#758197] mt-0.5">
                  Total Sales ({dateRangeLabel})
                </div>
              </div>
              <div className="hidden sm:flex items-center gap-1.5 text-xs font-medium text-[#758197]">
                <span className="w-2.5 h-2.5 rounded-full bg-[#0964D8]" aria-hidden="true" />
                <span>Sales</span>
              </div>
            </div>
          </div>

          <div className="h-48 sm:h-56 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={180}>
              <AreaChart data={safeArray(salesSeries)} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id="sellerSalesFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#0964D8" stopOpacity={0.22} />
                    <stop offset="100%" stopColor="#0964D8" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5EAF2" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: '#758197' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#758197' }}
                  axisLine={false}
                  tickLine={false}
                  width={48}
                />
                <Tooltip
                  formatter={(value: unknown) => [formatPrice(Number(value) || 0, currency), 'Sales']}
                  contentStyle={{
                    borderRadius: '12px',
                    borderColor: '#E5EAF2',
                    fontSize: '12px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="sales"
                  stroke="#0964D8"
                  strokeWidth={2.5}
                  fill="url(#sellerSalesFill)"
                  dot={{ r: 3.5, fill: '#0964D8', strokeWidth: 2, stroke: '#FFFFFF' }}
                  activeDot={{ r: 5 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* MOBILE QUICK ACTION BUTTONS (Right below Mobile Sales Performance) */}
        <div className="lg:hidden grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => onNavigateTab('add-product')}
            className="h-11 px-3 rounded-xl bg-[#0964D8] hover:bg-[#0756BE] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 shadow-xs cursor-pointer"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Add Product</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onSelectOrderFilter('all');
              onNavigateTab('orders');
            }}
            className="h-11 px-3 rounded-xl bg-[#0964D8] hover:bg-[#0756BE] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 shadow-xs cursor-pointer"
          >
            <ShoppingBag className="w-4 h-4 shrink-0" />
            <span>Manage Orders</span>
          </button>
        </div>

        {/* MOBILE TOP SELLING PRODUCTS (Right under the 2 quick-action buttons on mobile) */}
        {renderTopSellingCard('xl:hidden')}

        {/* Account Health Card */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-[#E5EAF2] dark:border-slate-800 p-4 sm:p-5 flex flex-col justify-between gap-4 shadow-2xs">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display font-bold text-sm sm:text-base text-[#17233B] flex items-center gap-2">
                <ShieldCheck className={`w-4 h-4 ${healthColor.icon} shrink-0`} />
                <span>Account Health</span>
              </h2>
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-xs font-bold ${healthColor.badge}`}
              >
                <CheckCircle2 className="w-3 h-3" />
                {accountHealth.statusLabel}
              </span>
            </div>

            <div>
              <div className="flex items-baseline gap-1">
                <span className="font-display font-extrabold text-3xl text-[#17233B] tabular-nums">
                  {accountHealth.score}
                </span>
                <span className="text-base font-bold text-[#758197] tabular-nums">/100</span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 mt-2.5 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${healthColor.bar}`}
                  style={{ width: `${accountHealth.score}%` }}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
              <div>
                <div className="text-[11px] text-[#758197] truncate">Order Completion</div>
                <div className="font-display font-extrabold text-base text-[#17233B] tabular-nums mt-0.5">
                  {accountHealth.orderCompletionRate}%
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#758197] truncate">Cancellation Rate</div>
                <div className="font-display font-extrabold text-base text-[#17233B] tabular-nums mt-0.5">
                  {accountHealth.cancellationRate}%
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#758197] truncate">Late Shipment</div>
                <div className="font-display font-extrabold text-base text-[#17233B] tabular-nums mt-0.5">
                  {accountHealth.lateShipmentRate}%
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#758197] truncate">Customer Rating</div>
                <div className="font-display font-extrabold text-base text-[#17233B] tabular-nums mt-0.5">
                  {accountHealth.customerRating > 0 ? `${accountHealth.customerRating}/5` : 'N/A'}
                </div>
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-1 border-t border-[#E5EAF2] dark:border-slate-800">
            <button
              type="button"
              onClick={() => onNavigateTab('health')}
              className="text-xs font-semibold text-[#0964D8] hover:underline inline-flex items-center gap-1 cursor-pointer pt-2"
            >
              View Details <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* LOWER 3-COLUMN SECTION (Action Center | Recent Orders | Top Selling Products) */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 items-stretch">
        {/* Card A: Action Center */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-[#E5EAF2] dark:border-slate-800 p-4 sm:p-5 flex flex-col justify-between shadow-2xs">
          <div>
            <div className="flex items-center justify-between gap-2 mb-3">
              <h2 className="font-display font-bold text-sm sm:text-base text-[#17233B] flex items-center gap-2">
                <Megaphone className="w-4 h-4 text-[#0964D8] shrink-0" />
                <span>Action Center</span>
              </h2>
              <span className="px-2.5 py-0.5 rounded-full bg-[#EF4444] text-white text-[11px] font-bold tabular-nums">
                {totalActionTasks} Task{totalActionTasks === 1 ? '' : 's'}
              </span>
            </div>

            <div className="divide-y divide-[#E5EAF2] dark:divide-slate-800">
              {safeArray(actionRows).map((row) => {
                const Icon = row.icon;
                return (
                  <button
                    key={row.label}
                    type="button"
                    onClick={row.onClick}
                    className="w-full py-2.5 flex items-center justify-between gap-2 text-left hover:bg-slate-50/80 rounded-lg px-1 -mx-1 cursor-pointer transition-colors"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${row.iconCls}`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                      </span>
                      <span className="text-xs font-medium text-[#17233B] truncate">
                        {row.label}
                      </span>
                    </span>
                    <span className="flex items-center gap-1.5 shrink-0">
                      <span
                        className={`min-w-[24px] h-5 px-1.5 rounded-full text-[11px] font-bold inline-flex items-center justify-center tabular-nums ${row.badgeCls}`}
                      >
                        {row.count}
                      </span>
                      <ChevronRight className="w-3.5 h-3.5 text-[#758197]" />
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-3 border-t border-[#E5EAF2] dark:border-slate-800 text-center">
            <button
              type="button"
              onClick={() => onNavigateTab('orders')}
              className="text-xs font-semibold text-[#0964D8] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              View All Tasks <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Card B: Recent Orders */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-[#E5EAF2] dark:border-slate-800 p-4 sm:p-5 flex flex-col justify-between shadow-2xs min-w-0">
          <div className="min-w-0">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h2 className="font-display font-bold text-sm sm:text-base text-[#17233B] flex items-center gap-2">
                <ShoppingCart className="w-4 h-4 text-[#0964D8] shrink-0" />
                <span>Recent Orders</span>
              </h2>
              <button
                type="button"
                onClick={() => {
                  onSelectOrderFilter('all');
                  onNavigateTab('orders');
                }}
                className="text-xs font-semibold text-[#0964D8] hover:underline inline-flex items-center gap-1 cursor-pointer shrink-0"
              >
                View All <ArrowRight className="w-3 h-3" />
              </button>
            </div>

            {safeArray(recentOrders).length === 0 ? (
              <div className="py-8 text-center text-xs text-[#758197]">
                No orders yet. Orders placed by customers will appear here in real time.
              </div>
            ) : (
              <div className="overflow-x-auto -mx-2 px-2">
                <table className="w-full text-xs">
                  <thead className="text-[#758197] text-left border-b border-[#E5EAF2] dark:border-slate-800">
                    <tr>
                      <th className="py-2 pr-2 font-semibold">Order ID</th>
                      <th className="py-2 pr-2 font-semibold">Product</th>
                      <th className="py-2 pr-2 font-semibold">Customer</th>
                      <th className="py-2 pr-2 font-semibold text-right">Amount</th>
                      <th className="py-2 font-semibold text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5EAF2] dark:divide-slate-800">
                    {safeArray(recentOrders).slice(0, 4).map((o) => {
                      const firstItem = safeArray(o.items)[0];
                      return (
                        <tr
                          key={o.id}
                          onClick={() => onOpenOrderDetail(o)}
                          className="hover:bg-slate-50/70 cursor-pointer"
                        >
                          <td className="py-2.5 pr-2 font-mono font-semibold text-[#17233B] whitespace-nowrap">
                            #{o.orderId.slice(-7)}
                          </td>
                          <td className="py-2.5 pr-2">
                            <div className="flex items-center gap-1.5 min-w-0 max-w-[120px]">
                              {firstItem?.imageUrl ? (
                                <img
                                  src={firstItem.imageUrl}
                                  alt={firstItem.title}
                                  className="w-6 h-6 rounded object-cover border border-[#E5EAF2] shrink-0"
                                />
                              ) : (
                                <Package className="w-4 h-4 text-[#758197] shrink-0" />
                              )}
                              <span className="truncate text-[#17233B] font-medium">
                                {firstItem?.title || 'Order Item'}
                              </span>
                            </div>
                          </td>
                          <td className="py-2.5 pr-2 text-[#758197] truncate max-w-[90px]">
                            {o.buyerName}
                          </td>
                          <td className="py-2.5 pr-2 text-right font-bold text-[#17233B] tabular-nums whitespace-nowrap">
                            {formatPrice(o.subtotal, currency)}
                          </td>
                          <td className="py-2.5 text-right whitespace-nowrap">
                            <span
                              className={`inline-flex px-2 py-0.5 rounded-full border text-[10px] font-bold ${getOrderBadgeClass(
                                o.fulfillmentStatus,
                              )}`}
                            >
                              {recentOrderBadgeLabel(o.fulfillmentStatus)}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Card C: Desktop Top Selling Products */}
        {renderTopSellingCard('hidden xl:flex')}
      </div>
    </div>
  );
};
