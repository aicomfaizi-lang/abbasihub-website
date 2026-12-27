import React, { useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  Ban,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  FolderTree,
  Image as ImageIcon,
  Layers,
  Loader2,
  MapPin,
  Package,
  Pencil,
  Plus,
  Search,
  Tag,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { db } from '../../lib/firebase';
import { useSiteConfig } from '../../context/SiteConfigContext';
import { cleanPlainString, compressImageToDataUrl } from '../../lib/imageCompress';
import { ProductMultiImageUploader } from '../../components/ProductMultiImageUploader';
import {
  estimateFirestoreDocBytes,
  getMainProductImage,
  getProductImages,
  PRODUCT_DOC_SAFE_MAX_BYTES,
  PRODUCT_SIZE_WARNING_MESSAGE,
  validateProductImageList,
} from '../../lib/productImages';
import { exportToCsv, formatPkr } from '../../lib/adminPermissions';
import {
  formatPhoneForDisplay,
  toInternationalPhone,
  validateAccountOrCheckoutPhone,
} from '../../lib/phoneValidation';
import { PhoneNumberInput } from '../../components/PhoneNumberInput';
import { isDemoProductRecord } from '../../data/demoCatalog';
import {
  BrandRecord,
  Category,
  DisputeRecord,
  MarketplaceOrder,
  Product,
  ProductAttribute,
  SellerStore,
  UserAddress,
  UserProfile,
  WalletTransaction,
} from '../../types/marketplace';
import { safeArray } from '../../lib/safeArrays';

const PAGE_SIZE = 10;
const cardCls = 'bg-white rounded-xl border border-slate-200 overflow-hidden';
const thCls = 'px-4 py-3 text-left text-xs text-slate-500 font-semibold bg-slate-50 border-b border-slate-100 whitespace-nowrap';
const tdCls = 'px-4 py-3 text-xs text-slate-700';

// =========================================================================
// 4. CUSTOMER MANAGEMENT
// =========================================================================
export const CustomerManagementPanel: React.FC<{
  customers: UserProfile[];
  orders: MarketplaceOrder[];
  disputes: DisputeRecord[];
  walletTransactions: WalletTransaction[];
  onRefresh: () => void;
  onLog: (action: string, targetType: string, targetId: string, details: string) => Promise<void>;
  showToast: (msg: string, type?: 'success' | 'info' | 'error') => void;
}> = ({ customers, orders, disputes, walletTransactions, onRefresh, onLog, showToast }) => {
  const safeCustomers = safeArray(customers);
  const safeOrders = safeArray(orders);
  const safeDisputes = safeArray(disputes);
  const safeWalletTx = safeArray(walletTransactions);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'deactivated' | 'blocked'>('all');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<UserProfile | null>(null);
  const [addresses, setAddresses] = useState<UserAddress[]>([]);
  const [loadingAddr, setLoadingAddr] = useState(false);
  const [editDraft, setEditDraft] = useState<{ displayName: string; phone: string; city: string; address: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return safeCustomers.filter((u) => {
      const status = u.accountStatus || 'active';
      if (statusFilter !== 'all' && status !== statusFilter) return false;
      if (!q) return true;
      return (
        (u.displayName || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        (u.phone || '').toLowerCase().includes(q) ||
        formatPhoneForDisplay(u.phone).toLowerCase().includes(q) ||
        (u.city || '').toLowerCase().includes(q)
      );
    });
  }, [safeCustomers, search, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const openCustomerModal = async (u: UserProfile) => {
    setSelected(u);
    setEditDraft({
      displayName: u.displayName || '',
      phone: toInternationalPhone(u.phone) || '',
      city: u.city || '',
      address: u.address || '',
    });
    setLoadingAddr(true);
    try {
      const snap = await getDocs(query(collection(db, 'users', u.uid, 'addresses'), limit(20)));
      setAddresses(snap.docs.map((d) => ({ ...(d.data() as UserAddress), id: d.id })));
    } catch {
      setAddresses([]);
    } finally {
      setLoadingAddr(false);
    }
  };

  const updateCustomerStatus = async (u: UserProfile, next: 'active' | 'deactivated' | 'blocked') => {
    try {
      await updateDoc(doc(db, 'users', u.uid), {
        accountStatus: next,
        updatedAt: new Date().toISOString(),
      });
      await onLog(`customer_${next}`, 'user', u.uid, `Set ${u.email} status to ${next}`);
      showToast(`Customer marked ${next}.`, 'success');
      if (selected?.uid === u.uid) setSelected({ ...u, accountStatus: next });
      onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update customer status.', 'error');
    }
  };

  const handleSaveCustomerEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || !editDraft) return;
    const trimmedPhone = cleanPlainString(editDraft.phone);
    const phoneCheck = validateAccountOrCheckoutPhone(trimmedPhone, selected.country || 'PK', { required: false });
    if (trimmedPhone && !phoneCheck.valid) {
      showToast(phoneCheck.error || 'Please enter a valid phone number.', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        displayName: cleanPlainString(editDraft.displayName).slice(0, 120),
        phone: (trimmedPhone ? phoneCheck.normalized : '').slice(0, 32),
        city: cleanPlainString(editDraft.city).slice(0, 80),
        address: cleanPlainString(editDraft.address).slice(0, 300),
        updatedAt: new Date().toISOString(),
      };
      await updateDoc(doc(db, 'users', selected.uid), payload);
      await onLog('customer_updated', 'user', selected.uid, `Updated profile for ${selected.email}`);
      setSelected({ ...selected, ...payload });
      showToast('Customer profile updated.', 'success');
      onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update customer.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const custOrders = selected ? safeOrders.filter((o) => o.buyerId === selected.uid) : [];
  const custDisputes = selected ? safeDisputes.filter((d) => d.buyerId === selected.uid) : [];
  const custTx = selected ? safeWalletTx.filter((t) => t.userId === selected.uid) : [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display font-extrabold text-xl text-slate-900 flex items-center gap-2">
            <Users className="w-5 h-5 text-[#0B5ED7]" /> Customer Management ({filtered.length})
          </h1>
          <p className="text-xs text-slate-500">Manage registered buyers, orders, addresses, complaints, and account status.</p>
        </div>
        <button
          type="button"
          onClick={() =>
            exportToCsv('abbasihub-customers.csv', [
              ['UID', 'Name', 'Email', 'Phone', 'Role', 'Status', 'City', 'Orders'],
              ...filtered.map((u) => [
                u.uid,
                u.displayName,
                u.email,
                formatPhoneForDisplay(u.phone),
                u.role,
                u.accountStatus || 'active',
                u.city || '',
                safeOrders.filter((o) => o.buyerId === u.uid).length,
              ]),
            ])
          }
          className="h-9 px-3 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 hover:bg-slate-50 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" /> Export CSV
        </button>
      </div>

      <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2">
        <div className="relative w-full sm:w-auto sm:flex-1 sm:min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder="Search by name, email, phone, or city..."
            className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-200 bg-white text-xs outline-none focus:border-[#0B5ED7]"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => { setStatusFilter(e.target.value as typeof statusFilter); setPage(1); }}
          className="w-full sm:w-auto h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs font-semibold"
        >
          <option value="all">All Statuses</option>
          <option value="active">Active</option>
          <option value="deactivated">Deactivated</option>
          <option value="blocked">Blocked</option>
        </select>
      </div>

      <div className={cardCls}>
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr>
                <th className={thCls}>Customer</th>
                <th className={thCls}>Phone / City</th>
                <th className={thCls}>Role</th>
                <th className={thCls}>Orders</th>
                <th className={thCls}>Status</th>
                <th className={thCls}>Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paged.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-xs text-slate-400">
                    No customers match your filter.
                  </td>
                </tr>
              ) : (
                paged.map((u) => {
                  const status = u.accountStatus || 'active';
                  const orderCount = safeOrders.filter((o) => o.buyerId === u.uid).length;
                  return (
                    <tr key={u.uid} className="hover:bg-slate-50/60">
                      <td className={tdCls}>
                        <div className="font-bold text-slate-900">{u.displayName || 'Unnamed'}</div>
                        <div className="text-[11px] text-slate-500">{u.email}</div>
                      </td>
                      <td className={tdCls}>
                        <div dir="ltr">{formatPhoneForDisplay(u.phone) || '—'}</div>
                        <div className="text-[11px] text-slate-500">{u.city || '—'}</div>
                      </td>
                      <td className={tdCls}>
                        <span className="uppercase text-[10px] font-bold text-[#0B5ED7]">{u.role}</span>
                      </td>
                      <td className={`${tdCls} font-bold tabular-nums`}>{orderCount}</td>
                      <td className={tdCls}>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            status === 'blocked'
                              ? 'bg-red-100 text-red-700'
                              : status === 'deactivated'
                                ? 'bg-amber-100 text-amber-700'
                                : 'bg-emerald-100 text-emerald-700'
                          }`}
                        >
                          {status}
                        </span>
                      </td>
                      <td className={tdCls}>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void openCustomerModal(u)}
                            className="h-7 px-2.5 rounded-md bg-blue-50 text-[#0B5ED7] hover:bg-blue-100 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Eye className="w-3 h-3" /> View
                          </button>
                          {status !== 'blocked' ? (
                            <button
                              type="button"
                              onClick={() => void updateCustomerStatus(u, 'blocked')}
                              className="h-7 px-2 rounded-md bg-red-50 text-red-700 hover:bg-red-100 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Ban className="w-3 h-3" /> Block
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => void updateCustomerStatus(u, 'active')}
                              className="h-7 px-2 rounded-md bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <CheckCircle2 className="w-3 h-3" /> Unblock
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
          <span>Page {page} of {totalPages}</span>
          <div className="flex gap-1.5">
            <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="h-7 px-2.5 rounded border border-slate-200 disabled:opacity-40 cursor-pointer"><ChevronLeft className="w-3.5 h-3.5" /></button>
            <button disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className="h-7 px-2.5 rounded border border-slate-200 disabled:opacity-40 cursor-pointer"><ChevronRight className="w-3.5 h-3.5" /></button>
          </div>
        </div>
      </div>

      {/* Customer Detail & Edit Modal */}
      {selected && editDraft && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h2 className="font-display font-extrabold text-lg text-slate-900">{selected.displayName}</h2>
                <p className="text-xs text-slate-500">{selected.email} · UID: {selected.uid}</p>
              </div>
              <button onClick={() => setSelected(null)} className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveCustomerEdit} className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200/80">
              <div className="sm:col-span-2 text-xs font-bold text-slate-800">Edit Customer Profile</div>
              <input value={editDraft.displayName} onChange={(e) => setEditDraft({ ...editDraft, displayName: e.target.value })} placeholder="Full Name" className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs" />
              <PhoneNumberInput
                id="admin-cust-phone"
                value={editDraft.phone}
                onChange={(val) => setEditDraft({ ...editDraft, phone: val })}
                required={false}
                hideLabel
                compact
              />
              <input value={editDraft.city} onChange={(e) => setEditDraft({ ...editDraft, city: e.target.value })} placeholder="City" className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs" />
              <input value={editDraft.address} onChange={(e) => setEditDraft({ ...editDraft, address: e.target.value })} placeholder="Address" className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs" />
              <div className="sm:col-span-2 flex flex-wrap gap-2">
                <button type="submit" disabled={saving} className="h-8 px-4 rounded-lg bg-[#0B5ED7] text-white text-xs font-semibold cursor-pointer">
                  {saving ? 'Saving...' : 'Save Changes'}
                </button>
                <button type="button" onClick={() => void updateCustomerStatus(selected, 'deactivated')} className="h-8 px-3 rounded-lg bg-amber-100 text-amber-800 text-xs font-semibold cursor-pointer">
                  Deactivate
                </button>
                <button type="button" onClick={() => void updateCustomerStatus(selected, 'blocked')} className="h-8 px-3 rounded-lg bg-red-100 text-red-700 text-xs font-semibold cursor-pointer">
                  Block
                </button>
                <button type="button" onClick={() => void updateCustomerStatus(selected, 'active')} className="h-8 px-3 rounded-lg bg-emerald-100 text-emerald-700 text-xs font-semibold cursor-pointer">
                  Activate
                </button>
              </div>
            </form>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-xl border border-slate-200 p-3.5 space-y-2">
                <div className="text-xs font-bold text-slate-900">Orders ({custOrders.length})</div>
                {custOrders.length === 0 ? (
                  <p className="text-xs text-slate-400">No orders placed.</p>
                ) : (
                  custOrders.slice(0, 6).map((o) => (
                    <div key={o.id} className="text-xs flex justify-between border-b border-slate-100 pb-1.5">
                      <span className="font-mono text-slate-700">{o.id}</span>
                      <span className="font-bold">{formatPkr(o.grandTotal)}</span>
                    </div>
                  ))
                )}
              </div>

              <div className="rounded-xl border border-slate-200 p-3.5 space-y-2">
                <div className="text-xs font-bold text-slate-900">Payment / Wallet Ledger ({custTx.length})</div>
                {custTx.length === 0 ? (
                  <p className="text-xs text-slate-400">No wallet transactions.</p>
                ) : (
                  custTx.slice(0, 6).map((t) => (
                    <div key={t.id} className="text-xs flex justify-between border-b border-slate-100 pb-1.5">
                      <span className="truncate max-w-[170px]">{t.title}</span>
                      <span className="font-bold">{formatPkr(t.amountPKR)}</span>
                    </div>
                  ))
                )}
              </div>

              <div className="rounded-xl border border-slate-200 p-3.5 space-y-2">
                <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-[#0B5ED7]" /> Saved Addresses ({addresses.length})
                </div>
                {loadingAddr ? (
                  <Loader2 className="w-4 h-4 animate-spin text-slate-400" />
                ) : safeArray(addresses).length === 0 ? (
                  <p className="text-xs text-slate-400">No saved addresses.</p>
                ) : (
                  safeArray(addresses).map((a) => (
                    <div key={a.id} className="text-xs border-b border-slate-100 pb-1.5">
                      <span className="font-bold">{a.label}:</span> {a.addressLine}, {a.city}
                    </div>
                  ))
                )}
              </div>

              <div className="rounded-xl border border-slate-200 p-3.5 space-y-2">
                <div className="text-xs font-bold text-slate-900">Complaints &amp; Returns ({custDisputes.length})</div>
                {custDisputes.length === 0 ? (
                  <p className="text-xs text-slate-400">No complaints recorded.</p>
                ) : (
                  custDisputes.map((d) => (
                    <div key={d.id} className="text-xs border-b border-slate-100 pb-1.5">
                      <span className="font-bold uppercase text-rose-700">{d.type}:</span> {d.reason.slice(0, 80)}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// =========================================================================
// 5. PRODUCT MANAGEMENT (Full CRUD, stock/price edit, filters, delete confirm)
// =========================================================================
export const ProductManagementPanel: React.FC<{
  products: Product[];
  categories: Category[];
  sellers: SellerStore[];
  adminUid: string;
  onRefresh: () => void;
  onLog: (action: string, targetType: string, targetId: string, details: string) => Promise<void>;
  showToast: (msg: string, type?: 'success' | 'info' | 'error') => void;
}> = ({ products, categories, sellers, adminUid, onRefresh, onLog, showToast }) => {
  const safeProducts = safeArray(products);
  const safeCategories = safeArray(categories);
  const safeSellers = safeArray(sellers);

  const [search, setSearch] = useState('');
  const [sellerFilter, setSellerFilter] = useState('all');
  const [catFilter, setCatFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortBy, setSortBy] = useState<'newest' | 'price_asc' | 'price_desc' | 'stock_low'>('newest');
  const [page, setPage] = useState(1);
  const { websiteName } = useSiteConfig();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    title: '',
    sku: '',
    brand: '',
    categoryId: safeCategories[0]?.id || 'electronics',
    sellerId: safeSellers[0]?.sellerId || 'seller-official',
    price: '',
    previousPrice: '',
    stock: '10',
    status: 'active' as Product['status'],
    images: [] as string[],
    description: '',
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = safeProducts.filter((p) => {
      if (sellerFilter !== 'all' && p.sellerId !== sellerFilter) return false;
      if (catFilter !== 'all' && p.categoryId !== catFilter) return false;
      if (statusFilter !== 'all' && (p.moderationStatus || p.status) !== statusFilter && p.status !== statusFilter) return false;
      if (!q) return true;
      return (
        (p.title || '').toLowerCase().includes(q) ||
        (p.sku || '').toLowerCase().includes(q) ||
        (p.brand || '').toLowerCase().includes(q) ||
        (p.sellerName || '').toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      if (sortBy === 'price_asc') return (Number(a.price) || 0) - (Number(b.price) || 0);
      if (sortBy === 'price_desc') return (Number(b.price) || 0) - (Number(a.price) || 0);
      if (sortBy === 'stock_low') return (Number(a.stock) || 0) - (Number(b.stock) || 0);
      return (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || '');
    });
  }, [catFilter, safeProducts, search, sellerFilter, sortBy, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const openAdd = () => {
    setEditing(null);
    setForm({
      title: '',
      sku: `AH-${Date.now().toString().slice(-5)}`,
      brand: '',
      categoryId: categories[0]?.id || 'electronics',
      sellerId: sellers[0]?.sellerId || 'seller-official',
      price: '',
      previousPrice: '',
      stock: '10',
      status: 'active',
      images: [],
      description: '',
    });
    setModalOpen(true);
  };

  const openEdit = (p: Product) => {
    setEditing(p);
    setForm({
      title: p.title || '',
      sku: p.sku || '',
      brand: p.brand || '',
      categoryId: p.categoryId || categories[0]?.id || 'electronics',
      sellerId: p.sellerId || 'seller-official',
      price: String(p.price ?? 0),
      previousPrice: p.previousPrice ? String(p.previousPrice) : '',
      stock: String(p.stock ?? 0),
      status: p.status || 'active',
      images: getProductImages(p),
      description: p.description || '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editing && isDemoProductRecord(editing)) {
      showToast('Demo products are display-only and separate from real products.', 'info');
      setModalOpen(false);
      return;
    }
    if (form.title.trim().length < 2) {
      showToast('Product title must be at least 2 characters.', 'error');
      return;
    }
    const price = Number(form.price);
    const stock = Number(form.stock);
    if (!Number.isFinite(price) || price < 0 || !Number.isFinite(stock) || stock < 0) {
      showToast('Enter valid price and stock values.', 'error');
      return;
    }
    const imgCheck = validateProductImageList(form.images);
    if (!imgCheck.valid) {
      showToast(imgCheck.error || 'Please upload at least 1 product image.', 'error');
      return;
    }
    setSaving(true);
    try {
      const now = new Date().toISOString();
      const cat = categories.find((c) => c.id === form.categoryId);
      const seller = sellers.find((s) => s.sellerId === form.sellerId);
      const id = editing?.id || `prod-${Date.now()}`;
      const record: Product = {
        ...(editing || {}),
        id,
        ownerId: editing?.ownerId || seller?.ownerId || adminUid,
        sellerId: (editing?.sellerId || form.sellerId || 'seller-official').replace(/[^a-zA-Z0-9_-]/g, '-'),
        sellerName: editing?.sellerName || seller?.storeName || `${websiteName} Official`,
        title: cleanPlainString(form.title).slice(0, 160),
        sku: cleanPlainString(form.sku || `AH-${Date.now().toString().slice(-5)}`).slice(0, 64),
        brand: cleanPlainString(form.brand || websiteName).slice(0, 80),
        categoryId: form.categoryId,
        categoryName: cat?.name || editing?.categoryName || 'General',
        price,
        ...(form.previousPrice ? { previousPrice: Number(form.previousPrice) || 0 } : {}),
        stock: Math.round(stock),
        status: form.status,
        moderationStatus: editing?.moderationStatus || 'approved',
        images: imgCheck.cleaned,
        imageUrl: imgCheck.cleaned[0],
        description: cleanPlainString(form.description).slice(0, 2500),
        rating: (editing?.reviewCount ?? 0) > 0 ? editing?.rating ?? 0 : 0,
        reviewCount: editing?.reviewCount ?? 0,
        shippingFee: editing?.shippingFee ?? 250,
        deliveryEstimate: editing?.deliveryEstimate || '2-4 business days',
        createdAt: editing?.createdAt || now,
        updatedAt: now,
      };
      if (estimateFirestoreDocBytes(record as unknown as Record<string, unknown>) > PRODUCT_DOC_SAFE_MAX_BYTES) {
        showToast(PRODUCT_SIZE_WARNING_MESSAGE, 'error');
        setSaving(false);
        return;
      }
      await setDoc(doc(db, 'products', id), record, { merge: true });
      await onLog(
        editing ? 'product_updated' : 'product_created',
        'product',
        id,
        `${editing ? 'Updated' : 'Created'} product "${record.title}" (PKR ${price}, stock ${record.stock})`,
      );
      setModalOpen(false);
      showToast(editing ? 'Product updated.' : 'Product created.', 'success');
      onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save product.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    if (isDemoProductRecord(deleteTarget)) {
      showToast('Demo products are hidden automatically when Demo Mode is OFF.', 'info');
      setDeleteTarget(null);
      return;
    }
    try {
      await deleteDoc(doc(db, 'products', deleteTarget.id));
      await onLog('product_deleted', 'product', deleteTarget.id, `Deleted product "${deleteTarget.title}"`);
      setDeleteTarget(null);
      showToast('Product deleted permanently.', 'info');
      onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not delete product.', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display font-extrabold text-xl text-slate-900 flex items-center gap-2">
            <Package className="w-5 h-5 text-[#0B5ED7]" /> Product Management ({filtered.length})
          </h1>
          <p className="text-xs text-slate-500">Create, edit, filter, adjust inventory stock, and manage marketplace catalog.</p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() =>
              exportToCsv('abbasihub-products.csv', [
                ['ID', 'Title', 'SKU', 'Seller', 'Category', 'Brand', 'Price', 'Stock', 'Status', 'Moderation'],
                ...filtered.map((p) => [p.id, p.title, p.sku, p.sellerName, p.categoryName, p.brand, p.price, p.stock, p.status, p.moderationStatus || 'approved']),
              ])
            }
            className="h-9 px-3 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> CSV
          </button>
          <button
            type="button"
            onClick={openAdd}
            className="h-9 px-4 rounded-lg bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Add Product
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
        <input
          value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(1); }}
          placeholder="Search title, SKU, brand..."
          className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs"
        />
        <select value={sellerFilter} onChange={(e) => { setSellerFilter(e.target.value); setPage(1); }} className="h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs">
          <option value="all">All Sellers</option>
          {safeSellers.map((s) => <option key={s.sellerId} value={s.sellerId}>{s.storeName}</option>)}
        </select>
        <select value={catFilter} onChange={(e) => { setCatFilter(e.target.value); setPage(1); }} className="h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs">
          <option value="all">All Categories</option>
          {safeCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} className="h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs">
          <option value="all">All Statuses</option>
          <option value="active">Active</option>
          <option value="draft">Draft</option>
          <option value="pending">Pending Review</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
          <option value="suspended">Suspended</option>
        </select>
        <select value={sortBy} onChange={(e) => setSortBy(e.target.value as typeof sortBy)} className="h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs">
          <option value="newest">Newest Updated</option>
          <option value="price_asc">Price: Low to High</option>
          <option value="price_desc">Price: High to Low</option>
          <option value="stock_low">Stock: Low First</option>
        </select>
      </div>

      <div className={cardCls}>
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr>
                <th className={thCls}>Product</th>
                <th className={thCls}>Seller / Category</th>
                <th className={thCls}>Price</th>
                <th className={thCls}>Stock</th>
                <th className={thCls}>Status</th>
                <th className={thCls}>Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paged.length === 0 ? (
                <tr><td colSpan={6} className="px-4 py-10 text-center text-xs text-slate-400">No products found.</td></tr>
              ) : (
                paged.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/60">
                    <td className={tdCls}>
                      <div className="flex items-center gap-2.5">
                        {getMainProductImage(p) ? (
                          <img src={getMainProductImage(p)} alt={p.title} className="w-10 h-10 rounded-lg object-cover border border-slate-200 shrink-0" />
                        ) : (
                          <div className="w-10 h-10 rounded-lg bg-slate-100 flex items-center justify-center shrink-0"><Package className="w-4 h-4 text-slate-400" /></div>
                        )}
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900 truncate max-w-[200px]">{p.title}</div>
                          <div className="text-[11px] text-slate-500">{p.sku} · {p.brand}</div>
                        </div>
                      </div>
                    </td>
                    <td className={tdCls}>
                      <div className="font-semibold">{p.sellerName}</div>
                      <div className="text-[11px] text-slate-500">{p.categoryName}</div>
                    </td>
                    <td className={`${tdCls} font-bold tabular-nums`}>{formatPkr(p.price)}</td>
                    <td className={`${tdCls} tabular-nums`}>
                      <span className={`font-bold ${p.stock <= 5 ? 'text-red-600' : 'text-slate-900'}`}>{p.stock}</span>
                    </td>
                    <td className={tdCls}>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                        p.moderationStatus === 'rejected' || p.moderationStatus === 'suspended'
                          ? 'bg-red-100 text-red-700'
                          : p.status === 'active'
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-amber-100 text-amber-700'
                      }`}>
                        {p.moderationStatus === 'rejected' ? 'rejected' : p.status}
                      </span>
                    </td>
                    <td className={tdCls}>
                      <div className="flex gap-1.5">
                        <button onClick={() => openEdit(p)} className="h-7 px-2.5 rounded-md bg-blue-50 text-[#0B5ED7] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer">
                          <Pencil className="w-3 h-3" /> Edit
                        </button>
                        <button onClick={() => setDeleteTarget(p)} className="h-7 px-2.5 rounded-md bg-red-50 text-red-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer">
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
          <span>Page {page} of {totalPages}</span>
          <div className="flex gap-1.5">
            <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="h-7 px-2.5 rounded border border-slate-200 disabled:opacity-40 cursor-pointer"><ChevronLeft className="w-3.5 h-3.5" /></button>
            <button disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className="h-7 px-2.5 rounded border border-slate-200 disabled:opacity-40 cursor-pointer"><ChevronRight className="w-3.5 h-3.5" /></button>
          </div>
        </div>
      </div>

      {/* Add / Edit Product Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form onSubmit={handleSave} className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4 shadow-2xl">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <h2 className="font-display font-extrabold text-lg text-slate-900">
                {editing ? 'Edit Product' : 'Add New Product'}
              </h2>
              <button type="button" onClick={() => setModalOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="text-xs font-semibold text-slate-700 block mb-1">Product Title *</label>
                <input required maxLength={160} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs" />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">SKU</label>
                <input maxLength={64} value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs" />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">Brand</label>
                <input maxLength={80} value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs" />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">Category</label>
                <select value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })} className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs bg-white">
                  {safeCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">Status</label>
                <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as Product['status'] })} className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs bg-white">
                  <option value="active">Active</option>
                  <option value="draft">Draft</option>
                  <option value="archived">Archived</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">Price (PKR) *</label>
                <input type="number" min={0} required value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs" />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">Stock Quantity *</label>
                <input type="number" min={0} required value={form.stock} onChange={(e) => setForm({ ...form, stock: e.target.value })} className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs" />
              </div>
              <div className="sm:col-span-2">
                <ProductMultiImageUploader
                  images={form.images}
                  onChange={(nextImages) => setForm({ ...form, images: nextImages })}
                  showToast={showToast}
                  isAdmin
                />
              </div>
              <div className="sm:col-span-2">
                <label className="text-xs font-semibold text-slate-700 block mb-1">Description</label>
                <textarea rows={3} maxLength={2500} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full p-3 rounded-lg border border-slate-200 text-xs" />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setModalOpen(false)} className="h-9 px-4 rounded-lg border border-slate-200 text-xs font-semibold cursor-pointer">Cancel</button>
              <button type="submit" disabled={saving} className="h-9 px-5 rounded-lg bg-[#0B5ED7] text-white text-xs font-bold cursor-pointer">
                {saving ? 'Saving...' : 'Save Product'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <h3 className="font-display font-extrabold text-base text-slate-900">Delete Product?</h3>
            <p className="text-xs text-slate-600">
              Permanently delete <strong>{deleteTarget.title}</strong> from the marketplace catalog? This action cannot be undone.
            </p>
            <div className="flex justify-end gap-2">
              <button onClick={() => setDeleteTarget(null)} className="h-9 px-4 rounded-lg border border-slate-200 text-xs font-semibold cursor-pointer">Cancel</button>
              <button onClick={() => void confirmDelete()} className="h-9 px-4 rounded-lg bg-red-600 text-white text-xs font-bold cursor-pointer">Delete Permanently</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// =========================================================================
// 7. CATEGORIES, BRANDS & ATTRIBUTES
// =========================================================================
export const CategoriesAttributesPanel: React.FC<{
  categories: Category[];
  products: Product[];
  brands: BrandRecord[];
  attributes: ProductAttribute[];
  onSaveCategory: (cat: Category & { imageUrl?: string }, isEdit: boolean) => Promise<void>;
  onDeleteCategory: (catId: string) => Promise<void>;
  onRefresh: () => void;
  onLog: (action: string, targetType: string, targetId: string, details: string) => Promise<void>;
  showToast: (msg: string, type?: 'success' | 'info' | 'error') => void;
}> = ({ categories, products, brands, attributes, onSaveCategory, onDeleteCategory, onRefresh, onLog, showToast }) => {
  const safeCategories = safeArray(categories);
  const safeProducts = safeArray(products);
  const safeBrands = safeArray(brands);
  const safeAttributes = safeArray(attributes);
  const [subTab, setSubTab] = useState<'categories' | 'brands' | 'attributes'>('categories');
  const [catName, setCatName] = useState('');
  const [catSubs, setCatSubs] = useState('');
  const [catImg, setCatImg] = useState('');
  const [editingCat, setEditingCat] = useState<Category | null>(null);
  const [reassignTarget, setReassignTarget] = useState<{ cat: Category; count: number; targetId: string } | null>(null);

  const [brandName, setBrandName] = useState('');
  const [attrName, setAttrName] = useState('');
  const [attrType, setAttrType] = useState<ProductAttribute['type']>('size');
  const [attrValues, setAttrValues] = useState('');

  const handleCatSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim()) return;
    const slug = catName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const cat = {
      id: editingCat?.id || slug || `cat-${Date.now()}`,
      name: cleanPlainString(catName).slice(0, 80),
      slug: editingCat?.slug || slug,
      iconName: editingCat?.iconName || 'Tag',
      sortOrder: editingCat?.sortOrder ?? categories.length + 1,
      active: editingCat?.active ?? true,
      subcategories: catSubs.split(',').map((s) => s.trim()).filter(Boolean),
      ...(catImg ? { imageUrl: catImg } : {}),
    };
    await onSaveCategory(cat, Boolean(editingCat));
    await onLog(editingCat ? 'category_updated' : 'category_created', 'category', cat.id, `${cat.name}`);
    setEditingCat(null); setCatName(''); setCatSubs(''); setCatImg('');
  };

  const requestDeleteCategory = (cat: Category) => {
    const count = products.filter((p) => p.categoryId === cat.id).length;
    if (count > 0) {
      const fallback = categories.find((c) => c.id !== cat.id)?.id || '';
      setReassignTarget({ cat, count, targetId: fallback });
    } else {
      void onDeleteCategory(cat.id);
    }
  };

  const confirmReassignAndDelete = async () => {
    if (!reassignTarget || !reassignTarget.targetId) return;
    const targetCat = categories.find((c) => c.id === reassignTarget.targetId);
    if (!targetCat) return;
    try {
      const batch = writeBatch(db);
      products.filter((p) => p.categoryId === reassignTarget.cat.id).forEach((p) => {
        batch.update(doc(db, 'products', p.id), {
          categoryId: targetCat.id,
          categoryName: targetCat.name,
          updatedAt: new Date().toISOString(),
        });
      });
      await batch.commit();
      await onDeleteCategory(reassignTarget.cat.id);
      await onLog('category_reassigned_deleted', 'category', reassignTarget.cat.id, `Reassigned ${reassignTarget.count} products to ${targetCat.name} and deleted ${reassignTarget.cat.name}`);
      setReassignTarget(null);
      onRefresh();
    } catch {
      showToast('Failed to reassign products before deletion.', 'error');
    }
  };

  const handleAddBrand = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!brandName.trim()) return;
    const id = `brand-${brandName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
    const rec: BrandRecord = {
      id,
      name: cleanPlainString(brandName).slice(0, 80),
      slug: id,
      active: true,
      updatedAt: new Date().toISOString(),
    };
    try {
      await setDoc(doc(db, 'brands', id), rec);
      await onLog('brand_created', 'brand', id, `Created brand ${rec.name}`);
      setBrandName('');
      showToast('Brand added.', 'success');
      onRefresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      showToast(
        msg.includes('Missing or insufficient permissions')
          ? 'Permission denied saving brand. Publish updated firestore.rules in Firebase Console.'
          : 'Could not save brand.',
        'error',
      );
    }
  };

  const handleAddAttribute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!attrName.trim()) return;
    const id = `attr-${attrName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
    const rec: ProductAttribute = {
      id,
      name: cleanPlainString(attrName).slice(0, 80),
      type: attrType,
      values: attrValues.split(',').map((v) => v.trim()).filter(Boolean),
      active: true,
      updatedAt: new Date().toISOString(),
    };
    try {
      await setDoc(doc(db, 'productAttributes', id), rec);
      await onLog('attribute_created', 'attribute', id, `Created attribute ${rec.name} (${rec.values.join(', ')})`);
      setAttrName(''); setAttrValues('');
      showToast('Product attribute saved.', 'success');
      onRefresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      showToast(
        msg.includes('Missing or insufficient permissions')
          ? 'Permission denied saving attribute. Publish updated firestore.rules in Firebase Console.'
          : 'Could not save product attribute.',
        'error',
      );
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display font-extrabold text-xl text-slate-900 flex items-center gap-2">
            <FolderTree className="w-5 h-5 text-[#0B5ED7]" /> Categories &amp; Attributes
          </h1>
          <p className="text-xs text-slate-500">Manage category hierarchy, safe reassignment, brands, and variation attributes (sizes, colors).</p>
        </div>
        <div className="flex gap-1.5">
          {([
            { id: 'categories', label: `Categories (${safeCategories.length})`, icon: FolderTree },
            { id: 'brands', label: `Brands (${safeBrands.length})`, icon: Tag },
            { id: 'attributes', label: `Attributes (${safeAttributes.length})`, icon: Layers },
          ] as const).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                onClick={() => setSubTab(t.id)}
                className={`h-9 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                  subTab === t.id ? 'bg-[#0B5ED7] text-white' : 'bg-white border border-slate-200 text-slate-700'
                }`}
              >
                <Icon className="w-3.5 h-3.5" /> {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {subTab === 'categories' && (
        <div className="space-y-4">
          <form onSubmit={handleCatSubmit} className="bg-white rounded-xl border border-slate-200 p-4 grid grid-cols-1 sm:grid-cols-4 gap-3">
            <input required value={catName} onChange={(e) => setCatName(e.target.value)} placeholder="Category Name *" className="h-9 px-3 rounded-lg border border-slate-200 text-xs" />
            <input value={catSubs} onChange={(e) => setCatSubs(e.target.value)} placeholder="Subcategories (comma separated)" className="h-9 px-3 rounded-lg border border-slate-200 text-xs sm:col-span-2" />
            <div className="flex gap-2">
              <label className="h-9 px-3 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0">
                <ImageIcon className="w-3.5 h-3.5 text-[#0B5ED7]" /> Img
                <input type="file" accept="image/*" className="hidden" onChange={async (e) => {
                  const f = e.target.files?.[0]; e.target.value = ''; if (!f) return;
                  try { setCatImg(await compressImageToDataUrl(f)); } catch { showToast('Invalid image.', 'error'); }
                }} />
              </label>
              <button type="submit" className="flex-1 h-9 px-3 rounded-lg bg-[#0B5ED7] text-white text-xs font-bold cursor-pointer">
                {editingCat ? 'Update' : 'Add'}
              </button>
            </div>
          </form>

          <div className={cardCls}>
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr>
                    <th className={thCls}>Category</th>
                    <th className={thCls}>Subcategories</th>
                    <th className={thCls}>Products Used</th>
                    <th className={thCls}>Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {safeCategories.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-10 text-center text-xs text-slate-400">
                        No items yet
                      </td>
                    </tr>
                  ) : (
                  safeCategories.map((c) => {
                    const count = safeProducts.filter((p) => p.categoryId === c.id).length;
                    const subs = safeArray<string>(c.subcategories);
                    return (
                      <tr key={c.id}>
                        <td className={`${tdCls} font-bold text-slate-900`}>{c.name}</td>
                        <td className={tdCls}>{subs.join(', ') || '—'}</td>
                        <td className={`${tdCls} font-bold tabular-nums`}>{count}</td>
                        <td className={tdCls}>
                          <div className="flex gap-1.5">
                            <button onClick={() => { setEditingCat(c); setCatName(c.name); setCatSubs(subs.join(', ')); }} className="h-7 px-2.5 rounded bg-blue-50 text-[#0B5ED7] text-[11px] font-semibold cursor-pointer">Edit</button>
                            <button onClick={() => requestDeleteCategory(c)} className="h-7 px-2.5 rounded bg-red-50 text-red-700 text-[11px] font-semibold cursor-pointer">Delete</button>
                          </div>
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
      )}

      {subTab === 'brands' && (
        <div className="space-y-4">
          <form onSubmit={handleAddBrand} className="bg-white rounded-xl border border-slate-200 p-4 flex gap-2">
            <input required value={brandName} onChange={(e) => setBrandName(e.target.value)} placeholder="Add new brand (e.g. Samsung, Nike, Haier)..." className="flex-1 h-9 px-3 rounded-lg border border-slate-200 text-xs" />
            <button type="submit" className="h-9 px-4 rounded-lg bg-[#0B5ED7] text-white text-xs font-bold cursor-pointer">Add Brand</button>
          </form>
          <div className={cardCls}>
            <div className="p-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
              {safeBrands.length === 0 ? <p className="col-span-full text-xs text-slate-400">No items yet</p> : safeBrands.map((b) => (
                <div key={b.id} className="border border-slate-200 rounded-lg p-3 flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900 truncate">{b.name}</span>
                  <button
                    onClick={async () => {
                      try {
                        await deleteDoc(doc(db, 'brands', b.id));
                        onRefresh();
                      } catch {
                        showToast('Permission denied deleting brand. Publish updated firestore.rules in Firebase Console.', 'error');
                      }
                    }}
                    className="text-red-500 hover:text-red-700 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {subTab === 'attributes' && (
        <div className="space-y-4">
          <form onSubmit={handleAddAttribute} className="bg-white rounded-xl border border-slate-200 p-4 grid grid-cols-1 sm:grid-cols-4 gap-3">
            <input required value={attrName} onChange={(e) => setAttrName(e.target.value)} placeholder="Attribute Name (e.g. Size, Color)" className="h-9 px-3 rounded-lg border border-slate-200 text-xs" />
            <select value={attrType} onChange={(e) => setAttrType(e.target.value as ProductAttribute['type'])} className="h-9 px-3 rounded-lg border border-slate-200 text-xs bg-white">
              <option value="size">Size</option>
              <option value="color">Color</option>
              <option value="select">Select</option>
              <option value="text">Text</option>
            </select>
            <input required value={attrValues} onChange={(e) => setAttrValues(e.target.value)} placeholder="Values (e.g. S, M, L, XL)" className="h-9 px-3 rounded-lg border border-slate-200 text-xs" />
            <button type="submit" className="h-9 px-4 rounded-lg bg-[#0B5ED7] text-white text-xs font-bold cursor-pointer">Save Attribute</button>
          </form>
          <div className={cardCls}>
            <div className="divide-y divide-slate-100">
              {safeAttributes.length === 0 ? <p className="p-6 text-center text-xs text-slate-400">No items yet</p> : safeAttributes.map((a) => (
                <div key={a.id} className="p-4 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-slate-900">{a.name} <span className="uppercase text-[10px] text-[#0B5ED7] ml-1">{a.type}</span></div>
                    <div className="text-[11px] text-slate-500 mt-0.5">{safeArray(a.values).join(', ') || '—'}</div>
                  </div>
                  <button
                    onClick={async () => {
                      try {
                        await deleteDoc(doc(db, 'productAttributes', a.id));
                        onRefresh();
                      } catch {
                        showToast('Permission denied deleting attribute. Publish updated firestore.rules in Firebase Console.', 'error');
                      }
                    }}
                    className="text-red-500 hover:text-red-700 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Safe Reassignment Dialog */}
      {reassignTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <h3 className="font-display font-extrabold text-base text-slate-900">Category In Use — Reassign Products</h3>
            <p className="text-xs text-slate-600">
              <strong>{reassignTarget.cat.name}</strong> has <strong>{reassignTarget.count}</strong> products. Choose a destination category before deleting:
            </p>
            <select value={reassignTarget.targetId} onChange={(e) => setReassignTarget({ ...reassignTarget, targetId: e.target.value })} className="w-full h-10 px-3 rounded-lg border border-slate-200 text-xs bg-white">
              {safeCategories.filter((c) => c.id !== reassignTarget.cat.id).map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <div className="flex justify-end gap-2">
              <button onClick={() => setReassignTarget(null)} className="h-9 px-4 rounded-lg border border-slate-200 text-xs font-semibold cursor-pointer">Cancel</button>
              <button onClick={() => void confirmReassignAndDelete()} className="h-9 px-4 rounded-lg bg-red-600 text-white text-xs font-bold cursor-pointer">Reassign &amp; Delete</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
