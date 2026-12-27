import React, { useState } from 'react';
import { doc, setDoc, updateDoc } from 'firebase/firestore';
import {
  CheckCircle2,
  Database,
  Download,
  Printer,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react';
import { db } from '../../lib/firebase';
import { useSiteConfig } from '../../context/SiteConfigContext';
import { formatPrice } from '../../data/catalog';
import {
  Category,
  CurrencyCode,
  DisputeRecord,
  MarketplaceOrder,
  PayoutRequest,
  Product,
  ProductReview,
  SellerOrder,
  SellerStore,
  UserProfile,
} from '../../types/marketplace';
import { safeArray } from '../../lib/safeArrays';

export type AdminSection =
  | 'dashboard'
  | 'sellers'
  | 'products'
  | 'orders'
  | 'customers'
  | 'categories'
  | 'payments'
  | 'shipping'
  | 'commission'
  | 'marketing'
  | 'returns'
  | 'reviews'
  | 'reports'
  | 'support'
  | 'cms'
  | 'notifications'
  | 'roles'
  | 'settings';

interface SharedModuleProps {
  section: AdminSection;
  searchQuery: string;
  currency: CurrencyCode;
  sellers: SellerStore[];
  products: Product[];
  orders: MarketplaceOrder[];
  sellerOrders: SellerOrder[];
  customers: UserProfile[];
  categories: Category[];
  payouts: PayoutRequest[];
  disputes: DisputeRecord[];
  reviews: ProductReview[];
  defaultCommission: number;
  setDefaultCommission: (val: number) => void;
  onUpdateSellerStatus: (sellerId: string, status: SellerStore['status']) => Promise<void>;
  onUpdateOrderStatus: (orderId: string, status: MarketplaceOrder['orderStatus']) => Promise<void>;
  onUpdatePayoutStatus: (id: string, status: PayoutRequest['status']) => Promise<void>;
  onUpdateDisputeStatus: (id: string, status: DisputeRecord['status']) => Promise<void>;
  onDeleteProduct: (productId: string) => Promise<void>;
  onDeleteReview: (reviewId: string) => Promise<void>;
  onSaveProduct: (product: Product) => Promise<void>;
  onExportCsv: (filename: string, rows: string[][]) => void;
  onSeedCatalog: () => Promise<void>;
  showToast: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

export const AdminModules: React.FC<SharedModuleProps> = (props) => {
  const {
    section,
    searchQuery,
    currency,
    sellers,
    products,
    orders,
    sellerOrders,
    customers,
    categories,
    payouts,
    disputes,
    reviews,
    defaultCommission,
    setDefaultCommission,
    onUpdateSellerStatus,
    onUpdateOrderStatus,
    onUpdatePayoutStatus,
    onUpdateDisputeStatus,
    onDeleteProduct,
    onDeleteReview,
    onSaveProduct,
    onExportCsv,
    onSeedCatalog,
    showToast,
  } = props;
  const safeSellers = safeArray(sellers);
  const safeProducts = safeArray(products);
  const safeOrders = safeArray(orders);
  const safeSellerOrders = safeArray(sellerOrders);
  const safeCustomers = safeArray(customers);
  const safeCategories = safeArray(categories);
  const safePayouts = safeArray(payouts);
  const safeDisputes = safeArray(disputes);
  const safeReviews = safeArray(reviews);

  const { websiteName } = useSiteConfig();
  const q = searchQuery.trim().toLowerCase();
  const [couponCode, setCouponCode] = useState('');
  const [couponDiscount, setCouponDiscount] = useState('10');
  const [coupons, setCoupons] = useState<Array<{ code: string; discount: number; active: boolean }>>([]);
  const [siteTitle, setSiteTitle] = useState(`${websiteName} — Everything You Need, All in One Place`);
  const [freeShipMin, setFreeShipMin] = useState('10000');
  const [newProdTitle, setNewProdTitle] = useState('');
  const [newProdPrice, setNewProdPrice] = useState('');
  const [newProdStock, setNewProdStock] = useState('20');
  const [newProdCat, setNewProdCat] = useState(safeCategories[0]?.id || 'electronics');

  const cardCls =
    'bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden';
  const thCls =
    'px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-100 dark:border-slate-800';
  const tdCls = 'px-4 py-3 text-sm text-slate-700 dark:text-slate-200';

  const handleSaveCommission = async () => {
    try {
      await setDoc(
        doc(db, 'config', 'marketplace'),
        {
          defaultCommissionRate: defaultCommission,
          freeShippingThreshold: Number(freeShipMin) || 10000,
          updatedAt: new Date().toISOString(),
        },
        { merge: true },
      );
      showToast(`Commission rate saved (${defaultCommission}%)`, 'success');
    } catch {
      showToast('Failed to save commission rate.', 'error');
    }
  };

  const handleAddCoupon = (e: React.FormEvent) => {
    e.preventDefault();
    if (!couponCode.trim()) return;
    setCoupons((prev) => [
      { code: couponCode.trim().toUpperCase(), discount: Number(couponDiscount) || 10, active: true },
      ...prev,
    ]);
    setCouponCode('');
    showToast('Coupon created in session.', 'success');
  };

  const handleQuickAddProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProdTitle.trim() || !newProdPrice) return;
    const cat = categories.find((c) => c.id === newProdCat);
    const prod: Product = {
      id: `prod-${Date.now()}`,
      sellerId: 'seller-admin',
      sellerName: `${websiteName} Official`,
      ownerId: 'admin',
      title: newProdTitle.trim(),
      sku: `AH-${Date.now().toString().slice(-5)}`,
      categoryId: newProdCat,
      categoryName: cat?.name || 'Electronics',
      brand: websiteName,
      price: Number(newProdPrice),
      stock: Number(newProdStock) || 10,
      status: 'active',
      visualKey: 'office',
      description: 'Official product listing managed by Super Admin.',
      rating: 0,
      reviewCount: 0,
      shippingFee: 0,
      deliveryEstimate: '2-4 business days',
    };
    await onSaveProduct(prod);
    setNewProdTitle('');
    setNewProdPrice('');
  };

  if (section === 'sellers') {
    const filtered = safeSellers.filter(
      (s) =>
        !q ||
        (s.storeName || '').toLowerCase().includes(q) ||
        (s.city || '').toLowerCase().includes(q) ||
        (s.status || '').toLowerCase().includes(q),
    );
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <h2 className="font-display font-bold text-xl text-slate-900 dark:text-white">Seller Management</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">Approve, reject, suspend, or audit independent storefronts.</p>
          </div>
          <button
            onClick={() =>
              onExportCsv(
                'abbasihub-sellers.csv',
                [
                  ['Store Name', 'City', 'Status', 'Commission %', 'Products', 'Rating'],
                  ...filtered.map((s) => [s.storeName, s.city, s.status, String(s.commissionRate), String(s.totalProducts), String(s.rating)]),
                ],
              )
            }
            className="h-9 px-3.5 rounded-lg bg-[#0B5ED7] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Export Sellers
          </button>
        </div>

        <div className={cardCls}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px]">
              <thead>
                <tr>
                  <th className={thCls}>Store</th>
                  <th className={thCls}>City</th>
                  <th className={thCls}>Commission</th>
                  <th className={thCls}>Products</th>
                  <th className={thCls}>Status</th>
                  <th className={`${thCls} text-right`}>Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-sm text-slate-500">
                      No sellers found in Firestore. Use &quot;Seed Starter Catalog&quot; to initialize.
                    </td>
                  </tr>
                ) : (
                  filtered.map((s) => (
                    <tr key={s.sellerId} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className={`${tdCls} font-semibold text-slate-900 dark:text-white`}>{s.storeName}</td>
                      <td className={tdCls}>{s.city}</td>
                      <td className={`${tdCls} tabular-nums`}>{s.commissionRate}%</td>
                      <td className={`${tdCls} tabular-nums`}>{s.totalProducts}</td>
                      <td className={tdCls}>
                        <span
                          className={`text-xs font-semibold uppercase ${
                            s.status === 'approved'
                              ? 'text-emerald-600'
                              : s.status === 'pending'
                              ? 'text-amber-600'
                              : 'text-red-600'
                          }`}
                        >
                          {s.status}
                        </span>
                      </td>
                      <td className={`${tdCls} text-right space-x-1.5 whitespace-nowrap`}>
                        <button
                          onClick={() => void onUpdateSellerStatus(s.sellerId, 'approved')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-xs font-semibold cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                        </button>
                        <button
                          onClick={() => void onUpdateSellerStatus(s.sellerId, 'suspended')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300 text-xs font-semibold cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5" /> Suspend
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
  }

  if (section === 'products') {
    const filtered = safeProducts.filter(
      (p) =>
        !q ||
        (p.title || '').toLowerCase().includes(q) ||
        (p.brand || '').toLowerCase().includes(q) ||
        (p.sellerName || '').toLowerCase().includes(q) ||
        (p.sku || '').toLowerCase().includes(q),
    );
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <h2 className="font-display font-bold text-xl text-slate-900 dark:text-white">Product Management</h2>
          <button
            onClick={() =>
              onExportCsv(
                'abbasihub-products.csv',
                [
                  ['Title', 'SKU', 'Category', 'Seller', 'Price PKR', 'Stock', 'Status'],
                  ...filtered.map((p) => [p.title, p.sku, p.categoryName, p.sellerName, String(p.price), String(p.stock), p.status]),
                ],
              )
            }
            className="h-9 px-3.5 rounded-lg bg-[#0B5ED7] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Export CSV
          </button>
        </div>

        <form onSubmit={handleQuickAddProduct} className={`${cardCls} p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3`}>
          <input
            required
            value={newProdTitle}
            onChange={(e) => setNewProdTitle(e.target.value)}
            placeholder="New product title..."
            className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs outline-none lg:col-span-2"
          />
          <select
            value={newProdCat}
            onChange={(e) => setNewProdCat(e.target.value)}
            className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs outline-none"
          >
            {safeCategories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
          <input
            required
            type="number"
            value={newProdPrice}
            onChange={(e) => setNewProdPrice(e.target.value)}
            placeholder="Price (PKR)"
            className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs outline-none"
          />
          <div className="flex gap-2">
            <input
              type="number"
              value={newProdStock}
              onChange={(e) => setNewProdStock(e.target.value)}
              placeholder="Stock"
              className="w-20 h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs outline-none"
            />
            <button type="submit" className="flex-1 h-9 rounded-lg bg-[#0B5ED7] text-white text-xs font-semibold cursor-pointer">
              Add
            </button>
          </div>
        </form>

        <div className={cardCls}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px]">
              <thead>
                <tr>
                  <th className={thCls}>Product</th>
                  <th className={thCls}>SKU</th>
                  <th className={thCls}>Seller</th>
                  <th className={thCls}>Price</th>
                  <th className={thCls}>Stock</th>
                  <th className={thCls}>Status</th>
                  <th className={`${thCls} text-right`}>Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-sm text-slate-500">
                      No items yet
                    </td>
                  </tr>
                ) : (
                filtered.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className={`${tdCls} font-semibold text-slate-900 dark:text-white`}>{p.title}</td>
                    <td className={`${tdCls} font-mono text-xs`}>{p.sku}</td>
                    <td className={tdCls}>{p.sellerName}</td>
                    <td className={`${tdCls} tabular-nums font-semibold`}>{formatPrice(p.price, currency)}</td>
                    <td className={`${tdCls} tabular-nums ${p.stock <= 10 ? 'text-red-600 font-bold' : ''}`}>
                      {p.stock}
                    </td>
                    <td className={`${tdCls} uppercase text-xs font-semibold text-emerald-600`}>{p.status}</td>
                    <td className={`${tdCls} text-right`}>
                      <button
                        onClick={() => void onDeleteProduct(p.id)}
                        className="p-1.5 rounded hover:bg-red-50 dark:hover:bg-red-950/60 text-red-600 cursor-pointer"
                        aria-label="Delete product"
                      >
                        <Trash2 className="w-4 h-4" />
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
  }

  if (section === 'orders') {
    const filtered = safeOrders.filter(
      (o) =>
        !q ||
        (o.id || '').toLowerCase().includes(q) ||
        (o.buyerName || '').toLowerCase().includes(q) ||
        (o.city || '').toLowerCase().includes(q),
    );
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <h2 className="font-display font-bold text-xl text-slate-900 dark:text-white">Order Management</h2>
          <div className="flex gap-2">
            <button
              onClick={() => window.print()}
              className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" /> Print
            </button>
            <button
              onClick={() =>
                onExportCsv(
                  'abbasihub-orders.csv',
                  [
                    ['Order ID', 'Customer', 'City', 'Payment', 'Total PKR', 'Status'],
                    ...filtered.map((o) => [o.id, o.buyerName, o.city, o.paymentMethod, String(o.grandTotal), o.orderStatus]),
                  ],
                )
              }
              className="h-9 px-3.5 rounded-lg bg-[#0B5ED7] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Export Orders
            </button>
          </div>
        </div>

        <div className={cardCls}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[740px]">
              <thead>
                <tr>
                  <th className={thCls}>Order #</th>
                  <th className={thCls}>Customer</th>
                  <th className={thCls}>City</th>
                  <th className={thCls}>Payment</th>
                  <th className={thCls}>Amount</th>
                  <th className={thCls}>Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-sm text-slate-500">
                      No live orders in Firestore yet.
                    </td>
                  </tr>
                ) : (
                  filtered.map((o) => (
                    <tr key={o.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className={`${tdCls} font-mono text-xs font-semibold text-[#0B5ED7]`}>#{o.id}</td>
                      <td className={tdCls}>{o.buyerName}</td>
                      <td className={tdCls}>{o.city}</td>
                      <td className={`${tdCls} uppercase text-xs`}>{o.paymentMethod}</td>
                      <td className={`${tdCls} tabular-nums font-semibold`}>{formatPrice(o.grandTotal, currency)}</td>
                      <td className={tdCls}>
                        <select
                          value={o.orderStatus}
                          onChange={(e) => void onUpdateOrderStatus(o.id, e.target.value as MarketplaceOrder['orderStatus'])}
                          className="h-8 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium"
                        >
                          <option value="pending">Pending</option>
                          <option value="confirmed">Confirmed</option>
                          <option value="shipped">Shipped</option>
                          <option value="delivered">Delivered</option>
                          <option value="cancelled">Cancelled</option>
                          <option value="refund_requested">Return Requested</option>
                          <option value="refunded">Refunded</option>
                        </select>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {safeSellerOrders.length > 0 && (
          <div className={cardCls}>
            <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 font-display font-bold text-sm text-slate-900 dark:text-white">
              Seller Sub-Orders ({safeSellerOrders.length})
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px]">
                <thead>
                  <tr>
                    <th className={thCls}>Parent Order</th>
                    <th className={thCls}>Seller</th>
                    <th className={thCls}>Subtotal</th>
                    <th className={thCls}>Admin Commission</th>
                    <th className={thCls}>Seller Net</th>
                    <th className={thCls}>Fulfillment</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {safeSellerOrders.map((so) => (
                    <tr key={so.id}>
                      <td className={`${tdCls} font-mono text-xs`}>#{so.orderId}</td>
                      <td className={tdCls}>{so.sellerName}</td>
                      <td className={`${tdCls} tabular-nums`}>{formatPrice(so.subtotal, currency)}</td>
                      <td className={`${tdCls} tabular-nums text-[#0B5ED7]`}>{formatPrice(so.commissionAmount, currency)} ({so.commissionRate}%)</td>
                      <td className={`${tdCls} tabular-nums font-semibold text-emerald-600`}>{formatPrice(so.sellerNetAmount, currency)}</td>
                      <td className={`${tdCls} uppercase text-xs font-semibold`}>{so.fulfillmentStatus}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (section === 'customers') {
    const filtered = safeCustomers.filter(
      (c) => !q || (c.displayName || '').toLowerCase().includes(q) || (c.email || '').toLowerCase().includes(q),
    );
    return (
      <div className={cardCls}>
        <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 font-display font-bold text-base text-slate-900 dark:text-white">
          Customer Management ({filtered.length})
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[600px]">
            <thead>
              <tr>
                <th className={thCls}>Name</th>
                <th className={thCls}>Email</th>
                <th className={thCls}>Role</th>
                <th className={thCls}>City</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.length === 0 ? (
                <tr><td colSpan={4} className="px-4 py-10 text-center text-sm text-slate-500">No items yet</td></tr>
              ) : (
                filtered.map((c) => (
                  <tr key={c.uid}>
                    <td className={`${tdCls} font-semibold text-slate-900 dark:text-white`}>{c.displayName}</td>
                    <td className={tdCls}>{c.email}</td>
                    <td className={`${tdCls} uppercase text-xs font-semibold text-[#0B5ED7]`}>{c.role}</td>
                    <td className={tdCls}>{c.city || '—'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (section === 'categories') {
    return (
      <div className={cardCls}>
        <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 font-display font-bold text-base text-slate-900 dark:text-white">
          Categories &amp; Brands ({safeCategories.length})
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 p-4">
          {safeCategories.length === 0 ? (
            <p className="col-span-full py-6 text-center text-sm text-slate-500">No items yet</p>
          ) : (
            safeCategories.map((cat) => (
              <div key={cat.id} className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40">
                <div className="font-semibold text-sm text-slate-900 dark:text-white">{cat.name}</div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  {safeArray<string>(cat.subcategories).slice(0, 3).join(' · ') || '—'}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  if (section === 'payments' || section === 'commission') {
    return (
      <div className="space-y-4">
        <div className={`${cardCls} p-5 space-y-4`}>
          <h2 className="font-display font-bold text-lg text-slate-900 dark:text-white">
            Commission Configuration &amp; Example
          </h2>
          <div className="flex flex-wrap items-end gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Global Commission Rate (%)
              </label>
              <input
                type="number"
                min={0}
                max={50}
                value={defaultCommission}
                onChange={(e) => setDefaultCommission(Number(e.target.value))}
                className="w-32 h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-bold tabular-nums"
              />
            </div>
            <button onClick={() => void handleSaveCommission()} className="h-10 px-5 rounded-lg bg-[#0B5ED7] text-white text-xs font-semibold cursor-pointer">
              Save Commission Rule
            </button>
            <div className="text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800 px-3 py-2 rounded-lg">
              Illustrative PKR 10,000 sale → Admin: <strong className="text-[#0B5ED7]">PKR {Math.round(100 * defaultCommission).toLocaleString()}</strong> · Seller: <strong className="text-emerald-600">PKR {Math.round(10000 - 100 * defaultCommission).toLocaleString()}</strong>
            </div>
          </div>
        </div>

        <div className={cardCls}>
          <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 font-display font-bold text-base text-slate-900 dark:text-white">
            Seller Payout Requests ({safePayouts.length})
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px]">
              <thead>
                <tr>
                  <th className={thCls}>Seller</th>
                  <th className={thCls}>Bank</th>
                  <th className={thCls}>Amount</th>
                  <th className={thCls}>Status</th>
                  <th className={`${thCls} text-right`}>Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {safePayouts.length === 0 ? (
                  <tr><td colSpan={5} className="px-4 py-8 text-center text-sm text-slate-500">No items yet</td></tr>
                ) : (
                  safePayouts.map((po) => (
                    <tr key={po.id}>
                      <td className={`${tdCls} font-semibold`}>{po.sellerName}</td>
                      <td className={tdCls}>{po.bankName}</td>
                      <td className={`${tdCls} tabular-nums font-bold`}>{formatPrice(po.amount, currency)}</td>
                      <td className={`${tdCls} uppercase text-xs font-semibold`}>{po.status}</td>
                      <td className={`${tdCls} text-right space-x-1.5`}>
                        <button onClick={() => void onUpdatePayoutStatus(po.id, 'paid')} className="px-2.5 py-1 rounded bg-emerald-50 text-emerald-700 text-xs font-semibold cursor-pointer">Mark Paid</button>
                        <button onClick={() => void onUpdatePayoutStatus(po.id, 'rejected')} className="px-2.5 py-1 rounded bg-red-50 text-red-700 text-xs font-semibold cursor-pointer">Reject</button>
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
  }

  if (section === 'returns' || section === 'support') {
    return (
      <div className={cardCls}>
        <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 font-display font-bold text-base text-slate-900 dark:text-white flex items-center justify-between">
          <span>{section === 'returns' ? 'Returns & Refunds' : 'Customer Support Tickets'} ({safeDisputes.length})</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[620px]">
            <thead>
              <tr>
                <th className={thCls}>Order</th>
                <th className={thCls}>Type</th>
                <th className={thCls}>Reason</th>
                <th className={thCls}>Status</th>
                <th className={`${thCls} text-right`}>Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {safeDisputes.length === 0 ? (
                <tr><td colSpan={5} className="px-4 py-8 text-center text-sm text-slate-500">No items yet</td></tr>
              ) : (
                safeDisputes.map((d) => (
                  <tr key={d.id}>
                    <td className={`${tdCls} font-mono text-xs`}>#{d.orderId}</td>
                    <td className={`${tdCls} uppercase text-xs font-semibold`}>{d.type}</td>
                    <td className={tdCls}>{d.reason}</td>
                    <td className={`${tdCls} uppercase text-xs font-semibold text-[#0B5ED7]`}>{d.status}</td>
                    <td className={`${tdCls} text-right space-x-1.5`}>
                      <button onClick={() => void onUpdateDisputeStatus(d.id, 'resolved')} className="px-2.5 py-1 rounded bg-emerald-50 text-emerald-700 text-xs font-semibold cursor-pointer">Resolve</button>
                      <button onClick={() => void onUpdateDisputeStatus(d.id, 'rejected')} className="px-2.5 py-1 rounded bg-red-50 text-red-700 text-xs font-semibold cursor-pointer">Reject</button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (section === 'reviews') {
    return (
      <div className={cardCls}>
        <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 font-display font-bold text-base text-slate-900 dark:text-white">
          Reviews &amp; Ratings Moderation ({safeReviews.length})
        </div>
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {safeReviews.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">No items yet</div>
          ) : (
            safeReviews.map((r) => (
              <div key={r.id} className="p-4 flex items-start justify-between gap-4">
                <div>
                  <div className="font-semibold text-sm text-slate-900 dark:text-white">
                    {r.buyerName} · <span className="text-amber-500">{r.rating}★</span>
                  </div>
                  <p className="text-sm text-slate-600 dark:text-slate-300 mt-0.5">{r.comment}</p>
                </div>
                <button onClick={() => void onDeleteReview(r.id)} className="text-red-600 hover:bg-red-50 p-1.5 rounded cursor-pointer">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  if (section === 'marketing') {
    return (
      <div className={`${cardCls} p-5 space-y-4`}>
        <h2 className="font-display font-bold text-lg text-slate-900 dark:text-white">Marketing &amp; Coupons</h2>
        <form onSubmit={handleAddCoupon} className="flex flex-wrap gap-3">
          <input value={couponCode} onChange={(e) => setCouponCode(e.target.value)} placeholder="Coupon Code (e.g. SAVE10)" className="h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm uppercase" />
          <input type="number" value={couponDiscount} onChange={(e) => setCouponDiscount(e.target.value)} placeholder="% Off" className="w-24 h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
          <button type="submit" className="h-10 px-5 rounded-lg bg-[#0B5ED7] text-white text-xs font-semibold cursor-pointer">Create Coupon</button>
        </form>
        {coupons.length === 0 ? (
          <p className="text-sm text-slate-500">No coupons created in this session yet.</p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {coupons.map((c) => (
              <div key={c.code} className="py-2.5 flex items-center justify-between text-sm">
                <span className="font-mono font-bold text-[#0B5ED7]">{c.code}</span>
                <span>{c.discount}% Discount</span>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (section === 'shipping' || section === 'settings' || section === 'cms') {
    return (
      <div className="space-y-4">
        <div className={`${cardCls} p-5 space-y-3`}>
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h2 className="font-display font-bold text-lg text-slate-900 dark:text-white">
              {section === 'shipping' ? 'Shipping & Courier Integrations' : section === 'cms' ? 'Website CMS & SEO Settings' : 'Marketplace Settings & Integrations'}
            </h2>
            <button onClick={() => void onSeedCatalog()} className="h-9 px-3.5 rounded-lg bg-[#0B5ED7] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer">
              <Database className="w-3.5 h-3.5" /> Seed Starter Catalog
            </button>
          </div>
          {section === 'cms' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
              <input value={siteTitle} onChange={(e) => setSiteTitle(e.target.value)} className="h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm sm:col-span-2" />
              <input value={freeShipMin} onChange={(e) => setFreeShipMin(e.target.value)} placeholder="Free shipping threshold (PKR)" className="h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
              <button onClick={() => void handleSaveCommission()} className="h-10 rounded-lg bg-[#0B5ED7] text-white text-xs font-semibold cursor-pointer">Save Settings</button>
            </div>
          )}
          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-sm pt-2">
            {[
              { name: 'Cash on Delivery (COD)', status: 'Operational', ok: true },
              { name: 'JazzCash Merchant API', status: 'Pending Merchant Credentials', ok: false },
              { name: 'Easypaisa Merchant API', status: 'Pending Merchant Credentials', ok: false },
              { name: 'Card Gateway & Raast', status: 'Pending Bank/PSP Approval', ok: false },
              { name: 'TCS / Leopards / PostEx APIs', status: 'Pending Courier API Keys', ok: false },
            ].map((item) => (
              <div key={item.name} className="py-2.5 flex items-center justify-between gap-4">
                <span className="font-medium text-slate-800 dark:text-slate-200">{item.name}</span>
                <span className={`text-xs font-semibold ${item.ok ? 'text-emerald-600' : 'text-amber-600'}`}>
                  {item.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (section === 'roles') {
    return (
      <div className={`${cardCls} p-5 space-y-3`}>
        <h2 className="font-display font-bold text-lg text-slate-900 dark:text-white flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-[#0B5ED7]" /> Admin Roles &amp; Security (RBAC)
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          {[
            'Super Admin (faiziabbas51214@gmail.com)',
            'Operations Admin',
            'Seller Manager',
            'Product Manager',
            'Order Manager',
            'Finance Manager',
            'Customer Support',
            'Marketing Manager',
            'Logistics Manager',
          ].map((role) => (
            <div key={role} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 font-semibold text-slate-800 dark:text-slate-200">
              {role}
            </div>
          ))}
        </div>
        <p className="text-xs text-slate-500">
          Server-side Firestore Security Rules strictly enforce `isAdmin()` with verified email checks (`email_verified == true`) and `/admins/{'{uid}'}` membership.
        </p>
      </div>
    );
  }

  // notifications / reports fallback
  return (
    <div className={`${cardCls} p-5 space-y-4`}>
      <div className="flex items-center justify-between flex-wrap gap-2">
        <h2 className="font-display font-bold text-lg text-slate-900 dark:text-white">
          {section === 'reports' ? 'Reports & Analytics' : 'Notifications & Alerts'}
        </h2>
        {section === 'reports' && (
          <button
            onClick={() =>
              onExportCsv(
                'abbasihub-summary-report.csv',
                [
                  ['Metric', 'Value'],
                  ['Total Sellers', String(sellers.length)],
                  ['Total Products', String(products.length)],
                  ['Total Orders', String(orders.length)],
                  ['Total Customers', String(customers.length)],
                  ['Pending Payouts', String(payouts.filter((p) => p.status === 'pending').length)],
                ],
              )
            }
            className="h-9 px-3.5 rounded-lg bg-[#0B5ED7] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Export Report CSV
          </button>
        )}
      </div>
      <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
        <li className="py-2.5">Pending seller approvals: <strong>{safeSellers.filter((s) => s.status === 'pending').length}</strong></li>
        <li className="py-2.5">Pending customer orders: <strong>{safeOrders.filter((o) => o.orderStatus === 'pending').length}</strong></li>
        <li className="py-2.5">Low stock products (≤ 15 units): <strong>{safeProducts.filter((p) => p.stock <= 15).length}</strong></li>
        <li className="py-2.5">Open return/support requests: <strong>{safeDisputes.filter((d) => d.status === 'open').length}</strong></li>
      </ul>
      {void updateDoc}
    </div>
  );
};
