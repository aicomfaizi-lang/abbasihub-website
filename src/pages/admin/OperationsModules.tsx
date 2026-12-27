import React, { useMemo, useState } from 'react';
import { deleteDoc, doc, setDoc, updateDoc } from 'firebase/firestore';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BarChart3,
  Download,
  FileText,
  Plus,
  Tag,
  Trash2,
  Truck,
} from 'lucide-react';
import { db } from '../../lib/firebase';
import { cleanPlainString } from '../../lib/imageCompress';
import { exportToCsv, formatPkr } from '../../lib/adminPermissions';
import { getSellerWalletBalance } from '../../lib/walletBalances';
import { TOP_30_COUNTRIES } from '../../data/worldLocations';
import {
  Coupon,
  MarketplaceOrder,
  SellerOrder,
  SellerStore,
  ShippingZone,
  StaticPageDoc,
  UserProfile,
} from '../../types/marketplace';
import { safeArray } from '../../lib/safeArrays';

const cardCls = 'bg-white rounded-xl border border-slate-200 overflow-hidden';
const thCls = 'px-4 py-3 text-left text-xs text-slate-500 font-semibold bg-slate-50 border-b border-slate-100 whitespace-nowrap';
const tdCls = 'px-4 py-3 text-xs text-slate-700';

// =========================================================================
// 14. SHIPPING MANAGEMENT
// =========================================================================
export const ShippingManagementPanel: React.FC<{
  zones: ShippingZone[];
  sellers: SellerStore[];
  onRefresh: () => void;
  onLog: (action: string, targetType: string, targetId: string, details: string) => Promise<void>;
  showToast: (msg: string, type?: 'success' | 'info' | 'error') => void;
}> = ({ zones, sellers, onRefresh, onLog, showToast }) => {
  const [name, setName] = useState('');
  const [region, setRegion] = useState('Worldwide');
  const [cities, setCities] = useState('');
  const [method, setMethod] = useState('Standard Courier');
  const [flatFee, setFlatFee] = useState('250');
  const [weightRate, setWeightRate] = useState('0');
  const [freeAbove, setFreeAbove] = useState('10000');
  const [estDays, setEstDays] = useState('2-4 business days');
  const [sellerId, setSellerId] = useState('');

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const id = `ship-${Date.now()}`;
    const record: ShippingZone = {
      id,
      name: cleanPlainString(name).slice(0, 80),
      region: cleanPlainString(region).slice(0, 60),
      cities: cities.split(',').map((c) => c.trim()).filter(Boolean),
      method: cleanPlainString(method).slice(0, 60),
      flatFee: Math.max(0, Number(flatFee) || 0),
      weightRatePerKg: Math.max(0, Number(weightRate) || 0),
      freeShippingAbove: Math.max(0, Number(freeAbove) || 0),
      estimatedDays: cleanPlainString(estDays).slice(0, 60),
      ...(sellerId ? { sellerSpecific: true, sellerId } : {}),
      active: true,
      updatedAt: new Date().toISOString(),
    };
    try {
      await setDoc(doc(db, 'shippingZones', id), record);
      await onLog('shipping_zone_created', 'shippingZone', id, `Created shipping zone "${record.name}" (Rs ${record.flatFee})`);
      setName(''); setCities(''); setSellerId('');
      showToast('Shipping zone saved.', 'success');
      onRefresh();
    } catch {
      showToast('Could not save shipping zone.', 'error');
    }
  };

  const safeZones = safeArray(zones);
  const safeSellers = safeArray(sellers);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-display font-extrabold text-xl text-slate-900 flex items-center gap-2">
          <Truck className="w-5 h-5 text-[#0B5ED7]" /> Shipping Management ({safeZones.length})
        </h1>
        <p className="text-xs text-slate-500">Configure shipping methods, zones, weight-based fees, free shipping rules, and delivery estimates.</p>
      </div>

      <form onSubmit={handleSave} className="bg-white rounded-xl border border-slate-200 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Zone Name (e.g. Global Express)" className="h-9 px-3 rounded-lg border border-slate-200 text-xs" />
        <select value={region} onChange={(e) => setRegion(e.target.value)} className="h-9 px-3 rounded-lg border border-slate-200 text-xs bg-white">
          <option value="Worldwide">🌐 Worldwide (All Countries)</option>
          {TOP_30_COUNTRIES.map((c) => (
            <option key={c.code} value={c.name}>{c.flag} {c.name}</option>
          ))}
        </select>
        <input value={cities} onChange={(e) => setCities(e.target.value)} placeholder="Cities / States (comma separated, optional)" className="h-9 px-3 rounded-lg border border-slate-200 text-xs" />
        <input value={method} onChange={(e) => setMethod(e.target.value)} placeholder="Shipping Method" className="h-9 px-3 rounded-lg border border-slate-200 text-xs" />
        <input type="number" min={0} value={flatFee} onChange={(e) => setFlatFee(e.target.value)} placeholder="Flat Fee (PKR)" className="h-9 px-3 rounded-lg border border-slate-200 text-xs" />
        <input type="number" min={0} value={weightRate} onChange={(e) => setWeightRate(e.target.value)} placeholder="Rate / kg (PKR)" className="h-9 px-3 rounded-lg border border-slate-200 text-xs" />
        <input type="number" min={0} value={freeAbove} onChange={(e) => setFreeAbove(e.target.value)} placeholder="Free Shipping Above" className="h-9 px-3 rounded-lg border border-slate-200 text-xs" />
        <input value={estDays} onChange={(e) => setEstDays(e.target.value)} placeholder="Est. Delivery (e.g. 2-4 days)" className="h-9 px-3 rounded-lg border border-slate-200 text-xs" />
        <select value={sellerId} onChange={(e) => setSellerId(e.target.value)} className="h-9 px-3 rounded-lg border border-slate-200 text-xs bg-white lg:col-span-2">
          <option value="">All Sellers (Global Rule)</option>
          {safeSellers.map((s) => <option key={s.sellerId} value={s.sellerId}>{s.storeName}</option>)}
        </select>
        <button type="submit" className="h-9 px-4 rounded-lg bg-[#0B5ED7] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer lg:col-span-2">
          <Plus className="w-4 h-4" /> Save Shipping Zone
        </button>
      </form>

      <div className={cardCls}>
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr>
                <th className={thCls}>Zone / Region</th>
                <th className={thCls}>Method / ETA</th>
                <th className={thCls}>Flat / Per Kg</th>
                <th className={thCls}>Free Above</th>
                <th className={thCls}>Status</th>
                <th className={thCls}>Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {safeZones.length === 0 ? (
                <tr><td colSpan={6} className="px-4 py-10 text-center text-xs text-slate-400">No items yet</td></tr>
              ) : (
                safeZones.map((z) => (
                  <tr key={z.id}>
                    <td className={tdCls}><div className="font-bold text-slate-900">{z.name}</div><div className="text-[11px] text-slate-500">{z.region} · {safeArray(z.cities).join(', ') || 'All cities'}</div></td>
                    <td className={tdCls}><div>{z.method}</div><div className="text-[11px] text-slate-500">{z.estimatedDays}</div></td>
                    <td className={`${tdCls} tabular-nums font-semibold`}>{formatPkr(z.flatFee)} / {formatPkr(z.weightRatePerKg || 0)}/kg</td>
                    <td className={`${tdCls} tabular-nums`}>{formatPkr(z.freeShippingAbove || 0)}</td>
                    <td className={tdCls}>
                      <button
                        onClick={async () => {
                          try {
                            await updateDoc(doc(db, 'shippingZones', z.id), { active: !z.active, updatedAt: new Date().toISOString() });
                            onRefresh();
                          } catch {
                            showToast('Permission denied updating shipping zone. Publish updated firestore.rules in Firebase Console.', 'error');
                          }
                        }}
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase cursor-pointer ${z.active ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-600'}`}
                      >
                        {z.active ? 'Active' : 'Inactive'}
                      </button>
                    </td>
                    <td className={tdCls}>
                      <button
                        onClick={async () => {
                          try {
                            await deleteDoc(doc(db, 'shippingZones', z.id));
                            await onLog('shipping_zone_deleted', 'shippingZone', z.id, z.name);
                            onRefresh();
                          } catch {
                            showToast('Permission denied deleting shipping zone. Publish updated firestore.rules in Firebase Console.', 'error');
                          }
                        }}
                        className="text-red-600 hover:underline text-[11px] font-semibold cursor-pointer"
                      >
                        Delete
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
// 15. COUPONS & PROMOTIONS
// =========================================================================
export const CouponsPromotionsPanel: React.FC<{
  coupons: Coupon[];
  sellers: SellerStore[];
  onRefresh: () => void;
  onLog: (action: string, targetType: string, targetId: string, details: string) => Promise<void>;
  showToast: (msg: string, type?: 'success' | 'info' | 'error') => void;
}> = ({ coupons, sellers, onRefresh, onLog, showToast }) => {
  const [code, setCode] = useState('');
  const [type, setType] = useState<'percentage' | 'fixed'>('percentage');
  const [value, setValue] = useState('10');
  const [minOrder, setMinOrder] = useState('1000');
  const [maxDiscount, setMaxDiscount] = useState('2000');
  const [usageLimit, setUsageLimit] = useState('100');
  const [perCustLimit, setPerCustLimit] = useState('1');
  const [expiresAt, setExpiresAt] = useState('');
  const [sellerId, setSellerId] = useState('');

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (cleanCode.length < 3) {
      showToast('Coupon code must be at least 3 characters.', 'error');
      return;
    }
    const id = `CPN-${cleanCode}`;
    const record: Coupon = {
      id,
      code: cleanCode,
      type,
      value: Math.max(1, Number(value) || 0),
      minOrderAmount: Math.max(0, Number(minOrder) || 0),
      maxDiscount: Math.max(0, Number(maxDiscount) || 0),
      usageLimit: Math.max(1, Number(usageLimit) || 100),
      perCustomerLimit: Math.max(1, Number(perCustLimit) || 1),
      usedCount: 0,
      expiresAt: expiresAt || new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
      ...(sellerId ? { sellerId } : {}),
      active: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    try {
      await setDoc(doc(db, 'coupons', id), record);
      await onLog('coupon_created', 'coupon', id, `Created coupon ${cleanCode} (${type} ${value})`);
      setCode('');
      showToast(`Coupon ${cleanCode} created.`, 'success');
      onRefresh();
    } catch {
      showToast('Could not save coupon.', 'error');
    }
  };

  const safeCoupons = safeArray(coupons);
  const safeCouponSellers = safeArray(sellers);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-display font-extrabold text-xl text-slate-900 flex items-center gap-2">
          <Tag className="w-5 h-5 text-[#0B5ED7]" /> Coupons &amp; Promotions ({safeCoupons.length})
        </h1>
        <p className="text-xs text-slate-500">Create percentage or fixed discount codes with usage limits, expiry dates, and seller restrictions.</p>
      </div>

      <form onSubmit={handleSave} className="bg-white rounded-xl border border-slate-200 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <input required value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="CODE (e.g. SAVE15)" className="h-9 px-3 rounded-lg border border-slate-200 text-xs font-mono uppercase" />
        <select value={type} onChange={(e) => setType(e.target.value as 'percentage' | 'fixed')} className="h-9 px-3 rounded-lg border border-slate-200 text-xs bg-white">
          <option value="percentage">Percentage (%)</option>
          <option value="fixed">Fixed Amount (PKR)</option>
        </select>
        <input type="number" min={1} value={value} onChange={(e) => setValue(e.target.value)} placeholder="Discount Value" className="h-9 px-3 rounded-lg border border-slate-200 text-xs" />
        <input type="number" min={0} value={minOrder} onChange={(e) => setMinOrder(e.target.value)} placeholder="Min Order (PKR)" className="h-9 px-3 rounded-lg border border-slate-200 text-xs" />
        <input type="number" min={0} value={maxDiscount} onChange={(e) => setMaxDiscount(e.target.value)} placeholder="Max Discount (PKR)" className="h-9 px-3 rounded-lg border border-slate-200 text-xs" />
        <input type="number" min={1} value={usageLimit} onChange={(e) => setUsageLimit(e.target.value)} placeholder="Total Usage Limit" className="h-9 px-3 rounded-lg border border-slate-200 text-xs" />
        <input type="number" min={1} value={perCustLimit} onChange={(e) => setPerCustLimit(e.target.value)} placeholder="Per Customer Limit" className="h-9 px-3 rounded-lg border border-slate-200 text-xs" />
        <input type="date" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} className="h-9 px-3 rounded-lg border border-slate-200 text-xs" />
        <select value={sellerId} onChange={(e) => setSellerId(e.target.value)} className="h-9 px-3 rounded-lg border border-slate-200 text-xs bg-white lg:col-span-2">
          <option value="">Platform-wide Coupon</option>
          {safeCouponSellers.map((s) => <option key={s.sellerId} value={s.sellerId}>{s.storeName} Only</option>)}
        </select>
        <button type="submit" className="h-9 px-4 rounded-lg bg-[#0B5ED7] text-white text-xs font-bold cursor-pointer lg:col-span-2">
          Create Coupon
        </button>
      </form>

      <div className={cardCls}>
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr>
                <th className={thCls}>Code</th>
                <th className={thCls}>Discount</th>
                <th className={thCls}>Min Order / Cap</th>
                <th className={thCls}>Usage</th>
                <th className={thCls}>Expiry</th>
                <th className={thCls}>Status</th>
                <th className={thCls}>Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {safeCoupons.length === 0 ? (
                <tr><td colSpan={7} className="px-4 py-10 text-center text-xs text-slate-400">No items yet</td></tr>
              ) : (
                safeCoupons.map((c) => (
                  <tr key={c.id}>
                    <td className={`${tdCls} font-mono font-extrabold text-[#0B5ED7]`}>{c.code}</td>
                    <td className={`${tdCls} font-bold`}>{c.type === 'percentage' ? `${c.value}%` : formatPkr(c.value)}</td>
                    <td className={tdCls}>{formatPkr(c.minOrderAmount)} / {formatPkr(c.maxDiscount || 0)}</td>
                    <td className={tdCls}>{c.usedCount} / {c.usageLimit || '∞'}</td>
                    <td className={tdCls}>{c.expiresAt}</td>
                    <td className={tdCls}>
                      <button
                        onClick={async () => {
                          try {
                            await updateDoc(doc(db, 'coupons', c.id), { active: !c.active, updatedAt: new Date().toISOString() });
                            onRefresh();
                          } catch {
                            showToast('Permission denied updating coupon. Publish updated firestore.rules in Firebase Console.', 'error');
                          }
                        }}
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase cursor-pointer ${c.active ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-600'}`}
                      >
                        {c.active ? 'Active' : 'Paused'}
                      </button>
                    </td>
                    <td className={tdCls}>
                      <button
                        onClick={async () => {
                          try {
                            await deleteDoc(doc(db, 'coupons', c.id));
                            await onLog('coupon_deleted', 'coupon', c.id, c.code);
                            onRefresh();
                          } catch {
                            showToast('Permission denied deleting coupon. Publish updated firestore.rules in Firebase Console.', 'error');
                          }
                        }}
                        className="text-red-600 hover:underline text-[11px] font-semibold cursor-pointer"
                      >
                        Delete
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
// 16. ANALYTICS & REPORTS (Date-filtered + CSV Export)
// =========================================================================
const isApprovedDeliveredOrder = (o: MarketplaceOrder) =>
  o.orderStatus === 'delivered' &&
  (o.paymentApprovedByAdmin === true ||
    Boolean(o.paymentApprovedBy) ||
    o.paymentStatus === 'paid');

export const AnalyticsReportsPanel: React.FC<{
  orders: MarketplaceOrder[];
  sellerOrders: SellerOrder[];
  customers: UserProfile[];
  sellers?: SellerStore[];
}> = ({ orders, sellerOrders, customers, sellers = [] }) => {
  const [period, setPeriod] = useState<'daily' | 'weekly' | 'monthly' | 'yearly'>('monthly');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const safeOrders = safeArray(orders);
  const safeSellerOrders = safeArray(sellerOrders);
  const safeCustomers = safeArray(customers);
  const safeSellers = safeArray(sellers);

  const filteredOrders = useMemo(() => {
    return safeOrders.filter((o) => {
      if (!o.createdAt) return true;
      const d = o.createdAt.slice(0, 10);
      if (fromDate && d < fromDate) return false;
      if (toDate && d > toDate) return false;
      return true;
    });
  }, [fromDate, safeOrders, toDate]);

  const totals = useMemo(() => {
    const approvedDelivered = filteredOrders.filter(isApprovedDeliveredOrder);
    const approvedDeliveredIds = new Set(approvedDelivered.map((o) => o.id));
    const totalSales = approvedDelivered.reduce((s, o) => s + (Number(o.grandTotal) || 0), 0);
    const totalRefunds = filteredOrders
      .filter((o) => o.orderStatus === 'refunded' || o.paymentStatus === 'refunded')
      .reduce((s, o) => s + (Number(o.grandTotal) || 0), 0);
    const totalCommission = safeSellerOrders
      .filter(
        (so) =>
          so.fulfillmentStatus === 'delivered' && approvedDeliveredIds.has(so.orderId),
      )
      .reduce((s, so) => s + (Number(so.commissionAmount) || 0), 0);
    const approvedSellerOwnerIds = new Set(
      safeSellers.filter((s) => s.status === 'approved').map((s) => s.ownerId).filter(Boolean),
    );
    const totalSellerEarnings = safeCustomers
      .filter(
        (u) =>
          (u.isSeller === true && u.sellerStatus === 'approved') ||
          approvedSellerOwnerIds.has(u.uid),
      )
      .reduce((s, u) => s + getSellerWalletBalance(u), 0);
    return { totalSales, totalRefunds, totalCommission, totalSellerEarnings, count: filteredOrders.length };
  }, [filteredOrders, safeCustomers, safeSellerOrders, safeSellers]);

  const groupedSeries = useMemo(() => {
    const map = new Map<string, { label: string; sales: number; orders: number }>();
    for (const o of filteredOrders) {
      if (!o.createdAt) continue;
      const dt = new Date(o.createdAt);
      if (Number.isNaN(dt.getTime())) continue;
      let key = o.createdAt.slice(0, 10);
      if (period === 'yearly') key = String(dt.getFullYear());
      else if (period === 'monthly') key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
      else if (period === 'weekly') {
        const week = Math.ceil(dt.getDate() / 7);
        key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')} W${week}`;
      }
      const cur = map.get(key) || { label: key, sales: 0, orders: 0 };
      if (isApprovedDeliveredOrder(o)) cur.sales += Number(o.grandTotal) || 0;
      cur.orders += 1;
      map.set(key, cur);
    }
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b)).map(([, v]) => v);
  }, [filteredOrders, period]);

  const paymentBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    for (const o of filteredOrders.filter(isApprovedDeliveredOrder)) {
      const k = String(o.paymentMethod || 'cod').replace(/_/g, ' ');
      map.set(k, (map.get(k) || 0) + (Number(o.grandTotal) || 0));
    }
    return Array.from(map.entries()).map(([method, total]) => ({ method, total }));
  }, [filteredOrders]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display font-extrabold text-xl text-slate-900 flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-[#0B5ED7]" /> Analytics &amp; Reports
          </h1>
          <p className="text-xs text-slate-500">Database-driven sales, commission, seller earnings, refunds, and payment channel reports.</p>
        </div>
        <button
          onClick={() =>
            exportToCsv(`abbasihub-report-${period}.csv`, [
              ['Period', 'Orders', 'Sales PKR'],
              ...groupedSeries.map((r) => [r.label, r.orders, r.sales]),
            ])
          }
          className="h-9 px-3 rounded-lg bg-[#0B5ED7] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" /> Export CSV Report
        </button>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-center gap-3">
        <select value={period} onChange={(e) => setPeriod(e.target.value as typeof period)} className="h-9 px-3 rounded-lg border border-slate-200 text-xs bg-white font-semibold">
          <option value="daily">Daily</option>
          <option value="weekly">Weekly</option>
          <option value="monthly">Monthly</option>
          <option value="yearly">Yearly</option>
        </select>
        <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="h-9 px-3 rounded-lg border border-slate-200 text-xs" />
        <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="h-9 px-3 rounded-lg border border-slate-200 text-xs" />
        {(fromDate || toDate) && (
          <button onClick={() => { setFromDate(''); setToDate(''); }} className="text-xs text-[#0B5ED7] hover:underline cursor-pointer">Clear Dates</button>
        )}
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-white rounded-xl border border-slate-200 p-4"><div className="text-[11px] text-slate-500">Total Sales</div><div className="font-display font-extrabold text-lg tabular-nums">{formatPkr(totals.totalSales)}</div></div>
        <div className="bg-white rounded-xl border border-slate-200 p-4"><div className="text-[11px] text-slate-500">Admin Commission</div><div className="font-display font-extrabold text-lg text-emerald-700 tabular-nums">{formatPkr(totals.totalCommission)}</div></div>
        <div className="bg-white rounded-xl border border-slate-200 p-4"><div className="text-[11px] text-slate-500">Seller Earnings</div><div className="font-display font-extrabold text-lg text-[#0B5ED7] tabular-nums">{formatPkr(totals.totalSellerEarnings)}</div></div>
        <div className="bg-white rounded-xl border border-slate-200 p-4"><div className="text-[11px] text-slate-500">Total Refunds</div><div className="font-display font-extrabold text-lg text-rose-600 tabular-nums">{formatPkr(totals.totalRefunds)}</div></div>
        <div className="bg-white rounded-xl border border-slate-200 p-4"><div className="text-[11px] text-slate-500">Registered Customers</div><div className="font-display font-extrabold text-lg tabular-nums">{safeCustomers.length}</div></div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-5 lg:col-span-2">
          <h3 className="font-display font-bold text-sm mb-3">Sales Trend ({period})</h3>
          {groupedSeries.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-xs text-slate-400">No sales in selected date range.</div>
          ) : (
            <div className="h-56 min-w-0">
              <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={210}>
                <BarChart data={groupedSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="sales" fill="#0B5ED7" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <h3 className="font-display font-bold text-sm mb-3">Payment Method Statistics</h3>
          <div className="space-y-2.5">
            {paymentBreakdown.length === 0 ? (
              <p className="text-xs text-slate-400">No payment data yet.</p>
            ) : paymentBreakdown.map((p) => (
              <div key={p.method} className="flex justify-between text-xs border-b border-slate-100 pb-2">
                <span className="uppercase font-semibold text-slate-700">{p.method}</span>
                <span className="font-bold tabular-nums">{formatPkr(p.total)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

// =========================================================================
// 17. WEBSITE BANNERS & STATIC PAGES (Supplements existing Website Editor)
// =========================================================================
const DEFAULT_STATIC_PAGES = [
  { slug: 'about-us', title: 'About Us' },
  { slug: 'contact-us', title: 'Contact Us' },
  { slug: 'privacy-policy', title: 'Privacy Policy' },
  { slug: 'terms-and-conditions', title: 'Terms and Conditions' },
];

export const WebsiteBannersAndPagesPanel: React.FC<{
  staticPages: StaticPageDoc[];
  onRefresh: () => void;
  onLog: (action: string, targetType: string, targetId: string, details: string) => Promise<void>;
  showToast: (msg: string, type?: 'success' | 'info' | 'error') => void;
}> = ({ staticPages, onRefresh, onLog, showToast }) => {
  const safeStaticPages = safeArray(staticPages);
  const [selectedSlug, setSelectedSlug] = useState('about-us');
  const currentPage = safeStaticPages.find((p) => p.slug === selectedSlug);
  const [pageContent, setPageContent] = useState(currentPage?.content || '');

  const handleSaveStaticPage = async () => {
    const meta = DEFAULT_STATIC_PAGES.find((p) => p.slug === selectedSlug)!;
    try {
      await setDoc(doc(db, 'staticPages', selectedSlug), {
        slug: selectedSlug,
        title: meta.title,
        content: pageContent.slice(0, 15000),
        published: true,
        updatedAt: new Date().toISOString(),
      });
      await onLog('static_page_updated', 'staticPage', selectedSlug, `Updated ${meta.title}`);
      showToast(`${meta.title} saved.`, 'success');
      onRefresh();
    } catch {
      showToast('Permission denied saving static page. Publish updated firestore.rules in Firebase Console.', 'error');
    }
  };

  return (
    <div className="space-y-5">
      {/* Static Pages Editor */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
        <div className="font-display font-bold text-sm text-slate-900 flex items-center gap-2">
          <FileText className="w-4 h-4 text-[#0B5ED7]" /> Static Pages Editor
        </div>
        <div className="flex flex-wrap gap-2">
          {DEFAULT_STATIC_PAGES.map((p) => (
            <button
              key={p.slug}
              onClick={() => {
                setSelectedSlug(p.slug);
                setPageContent(safeStaticPages.find((sp) => sp.slug === p.slug)?.content || '');
              }}
              className={`h-8 px-3 rounded-lg text-xs font-semibold cursor-pointer ${selectedSlug === p.slug ? 'bg-[#0B5ED7] text-white' : 'bg-slate-100 text-slate-700'}`}
            >
              {p.title}
            </button>
          ))}
        </div>
        <textarea rows={5} value={pageContent} onChange={(e) => setPageContent(e.target.value)} placeholder="Write page content here..." className="w-full p-3 rounded-lg border border-slate-200 text-xs" />
        <button onClick={() => void handleSaveStaticPage()} className="h-9 px-4 rounded-lg bg-[#0B5ED7] text-white text-xs font-bold cursor-pointer">Save Page</button>
      </div>
    </div>
  );
};
