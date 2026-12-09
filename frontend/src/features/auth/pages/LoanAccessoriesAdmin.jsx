import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Pencil, Plus, RefreshCw, Trash2, X } from 'lucide-react';
import { api } from '../../../shared/api/apiClient';
import { notifyProductsChanged, subscribeProductsChanged } from '../../products/api/productApi';
import { bookingStatusLabel } from '../../bookings/bookingLifecycle';
import { localTime } from '../../../shared/utils/format';
import './LoanAccessoriesAdmin.css';

const emptyDraft = {
  categoryId: '',
  name: '',
  brand: 'PickleZone',
  description: '',
  emoji: '🏓',
  imageUrl: '',
  sku: '',
  price: '100000',
  totalStock: '20',
};

function isGearCategoryObj(cat) {
  const slug = (cat.slug || '').toLowerCase();
  const name = (cat.name || '').toLowerCase();
  return slug.includes('vot') || slug.includes('phu-kien')
    || name.includes('vợt') || name.includes('bóng') || name.includes('banh') || name.includes('phụ kiện');
}

export default function LoanAccessoriesAdmin({ categories = [], onChanged }) {
  const [data, setData] = useState({ accessories: [], activeLoans: [] });
  const [drafts, setDrafts] = useState({});
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  const [modalTarget, setModalTarget] = useState(null);
  const [form, setForm] = useState(emptyDraft);
  const [initialForm, setInitialForm] = useState(emptyDraft);
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(null);

  const gearCategories = useMemo(() => {
    const matched = categories.filter(isGearCategoryObj);
    return matched.length ? matched : categories;
  }, [categories]);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(''), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const load = useCallback((silent = false) => {
    if (!silent) setLoading(true);
    api('/admin/loan-accessories')
      .then(res => {
        setData(res);
        setDrafts(() => {
          const next = {};
          for (const item of res.accessories) {
            next[item.variantId] = String(item.totalStock);
          }
          return next;
        });
        setError('');
      })
      .catch(e => setError(e.message || 'Không tải được dữ liệu phụ kiện mượn.'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load(false);
    const onSync = () => load(true);
    const unsubscribe = subscribeProductsChanged(onSync);
    const timer = window.setInterval(() => { if (document.visibilityState !== 'hidden') load(true); }, 5000);
    window.addEventListener('focus', onSync);
    return () => {
      unsubscribe();
      window.clearInterval(timer);
      window.removeEventListener('focus', onSync);
    };
  }, [load]);

  useEffect(() => {
    if (!modalTarget && !confirmDelete) return undefined;
    const onKey = event => {
      if (event.key !== 'Escape' || saving) return;
      if (confirmDelete) setConfirmDelete(null);
      else setModalTarget(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modalTarget, confirmDelete, saving]);

  function openCreate() {
    const defaultCatId = String(gearCategories[0]?.id || '');
    const next = { ...emptyDraft, categoryId: defaultCatId };
    setForm(next);
    setInitialForm(next);
    setModalError('');
    setModalTarget('new');
  }

  function openEdit(item) {
    const next = {
      categoryId: String(item.categoryId || gearCategories[0]?.id || ''),
      name: item.name || '',
      brand: item.brand || 'PickleZone',
      description: item.description || '',
      emoji: item.emoji || '🏓',
      imageUrl: item.imageUrl || '',
      sku: item.sku || '',
      price: String(item.price ?? '100000'),
      totalStock: String(item.totalStock ?? 0),
    };
    setForm(next);
    setInitialForm(next);
    setModalError('');
    setModalTarget(item);
  }

  const hasChanges = modalTarget === 'new' || (
    String(form.categoryId) !== String(initialForm.categoryId) ||
    form.name !== initialForm.name ||
    form.brand !== initialForm.brand ||
    form.description !== initialForm.description ||
    form.emoji !== initialForm.emoji ||
    form.imageUrl !== initialForm.imageUrl ||
    Number(form.price) !== Number(initialForm.price) ||
    Number(form.totalStock) !== Number(initialForm.totalStock)
  );

  async function saveModal(event) {
    event.preventDefault();
    if (saving || (modalTarget !== 'new' && !hasChanges)) return;
    setSaving(true);
    setModalError('');
    try {
      const payload = {
        categoryId: Number(form.categoryId),
        name: form.name.trim(),
        brand: form.brand.trim(),
        description: form.description,
        emoji: form.emoji.trim() || '🏓',
        imageUrl: form.imageUrl.trim() || null,
        price: Number(form.price),
        totalStock: Number(form.totalStock),
      };
      if (modalTarget === 'new') {
        await api('/admin/loan-accessories', {
          method: 'POST',
          body: { ...payload, sku: form.sku.trim() },
        });
        setToast(`Đã thêm phụ kiện “${payload.name}” thành công.`);
      } else {
        await api(`/admin/loan-accessories/${modalTarget.productId}`, {
          method: 'PATCH',
          body: payload,
        });
        setToast(`Đã cập nhật phụ kiện “${payload.name}” thành công.`);
      }
      setModalTarget(null);
      notifyProductsChanged();
      await load(true);
      onChanged?.();
    } catch (e) {
      setModalError(e.message || 'Không thể lưu phụ kiện.');
    } finally {
      setSaving(false);
    }
  }

  async function executeDelete() {
    if (!confirmDelete || saving) return;
    setSaving(true);
    setError('');
    try {
      await api(`/admin/loan-accessories/${confirmDelete.productId}`, { method: 'DELETE' });
      setToast(`Đã xóa phụ kiện “${confirmDelete.name}” thành công.`);
      setConfirmDelete(null);
      if (modalTarget && modalTarget !== 'new' && modalTarget.productId === confirmDelete.productId) {
        setModalTarget(null);
      }
      notifyProductsChanged();
      await load(true);
      onChanged?.();
    } catch (e) {
      setError(e.message || 'Không thể xóa phụ kiện này.');
      setConfirmDelete(null);
    } finally {
      setSaving(false);
    }
  }

  async function saveStock(item) {
    const target = Number(drafts[item.variantId]);
    if (!Number.isInteger(target) || target < 0) {
      setError('Số lượng phải là số nguyên không âm.');
      return;
    }
    setBusyId(`stock-${item.variantId}`); setError('');
    try {
      await api(`/admin/loan-accessories/${item.variantId}/stock`, {
        method: 'PATCH',
        body: { totalStock: target },
      });
      setToast(`Đã cập nhật số lượng “${item.name}” thành ${target}.`);
      notifyProductsChanged();
      await load(true);
      onChanged?.();
    } catch (e) {
      setError(e.message || 'Không thể cập nhật số lượng.');
    } finally {
      setBusyId(null);
    }
  }

  async function markReturned(loan) {
    setBusyId(`return-${loan.bookingId}`); setError('');
    try {
      await api(`/admin/loan-accessories/bookings/${loan.bookingId}/return`, { method: 'POST' });
      setToast(`Đã xác nhận trả phụ kiện cho phiếu ${loan.bookingCode}.`);
      notifyProductsChanged();
      await load(true);
      onChanged?.();
    } catch (e) {
      setError(e.message || 'Không thể xác nhận trả phụ kiện.');
    } finally {
      setBusyId(null);
    }
  }

  const totalStock = data.accessories.reduce((s, a) => s + a.totalStock, 0);
  const totalBorrowed = data.accessories.reduce((s, a) => s + a.borrowedQty, 0);
  const totalAvailable = data.accessories.reduce((s, a) => s + a.availableQty, 0);
  const filteredAccessories = data.accessories.filter(item =>
    `${item.name} ${item.sku} ${item.category}`.toLowerCase().includes(search.trim().toLowerCase())
  );

  return <div className="loan-admin">
    <div className="loan-admin-header">
      <div>
        <h2>Phụ kiện khách hàng mượn</h2>
        <p>Quản lý thêm, sửa, xóa và số lượng vợt &amp; bóng cho mượn miễn phí tại sân. Khách mượn sẽ tự động trừ và hoàn lại khi trả sân.</p>
      </div>
      <div className="loan-admin-head-actions">
        <button type="button" className="btn primary" onClick={openCreate}><Plus size={16}/> Thêm phụ kiện</button>
        <button type="button" className="btn outline" disabled={loading} onClick={() => load(false)}><RefreshCw size={16}/> Tải lại</button>
      </div>
    </div>

    <div className="loan-stats-grid">
      <div className="loan-stat-card"><span>Tổng số lượng kho</span><b>{totalStock}</b></div>
      <div className="loan-stat-card is-borrowed"><span>Khách đang mượn</span><b>{totalBorrowed}</b></div>
      <div className="loan-stat-card is-available"><span>Còn lại sẵn sàng</span><b>{totalAvailable}</b></div>
      <div className="loan-stat-card"><span>Phiếu đang mượn</span><b>{data.activeLoans.length}</b></div>
    </div>

    {error && <p className="inline-message error" role="alert">{error}</p>}

    <div className="table-card">
      <div className="loan-table-toolbar">
        <h3>Kho vợt &amp; bóng cho mượn</h3>
        <input
          className="loan-search-input"
          aria-label="Tìm phụ kiện"
          placeholder="Tìm theo tên hoặc SKU…"
          value={search}
          onChange={e => setSearch(e.target.value)}
        />
      </div>
      <div className="table-scroll">
        <table>
          <thead><tr><th>Sản phẩm</th><th>Danh mục</th><th>SKU</th><th>Tổng số lượng</th><th>Đang mượn</th><th>Còn lại</th><th>Thao tác</th></tr></thead>
          <tbody>
            {filteredAccessories.map(item => {
              const busy = busyId === `stock-${item.variantId}`;
              return <tr key={item.variantId}>
                <td><div className="loan-product-cell">{item.imageUrl ? <img src={item.imageUrl} alt=""/> : <span className="loan-emoji">{item.emoji || '🏓'}</span>}<strong>{item.name}</strong></div></td>
                <td>{item.category}</td>
                <td>{item.sku}</td>
                <td>
                  <div className="loan-stock-edit">
                    <input className="loan-stock-input" type="number" min={item.borrowedQty} value={drafts[item.variantId] ?? item.totalStock} onChange={e => setDrafts(c => ({ ...c, [item.variantId]: e.target.value }))}/>
                    <button type="button" className="order-action order-action-primary" disabled={busy || Number(drafts[item.variantId]) === item.totalStock} onClick={() => saveStock(item)}>{busy ? '…' : 'Lưu'}</button>
                  </div>
                </td>
                <td><span className="loan-pill borrowed">{item.borrowedQty}</span></td>
                <td><span className="loan-pill available">{item.availableQty}</span></td>
                <td>
                  <div className="orders-actions">
                    <button type="button" className="order-action order-action-primary" onClick={() => openEdit(item)}><Pencil size={13}/> Sửa</button>
                    <button type="button" className="order-action order-action-cancel" onClick={() => setConfirmDelete(item)}><Trash2 size={13}/> Xóa</button>
                  </div>
                </td>
              </tr>;
            })}
            {!filteredAccessories.length && <tr><td colSpan={7} className="loan-empty-cell">Chưa có phụ kiện phù hợp.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>

    <div className="table-card">
      <h3>Phiếu sân đang mượn vợt &amp; bóng</h3>
      {!data.activeLoans.length ? <p className="loan-empty">Hiện chưa có khách nào đang mượn vợt hay bóng.</p> : (
        <div className="table-scroll">
          <table>
            <thead><tr><th>Mã phiếu</th><th>Khách hàng</th><th>Sân &amp; lịch</th><th>Vợt &amp; bóng đang mượn</th><th>Trạng thái phiếu</th><th>Thao tác</th></tr></thead>
            <tbody>
              {data.activeLoans.map(loan => {
                const busy = busyId === `return-${loan.bookingId}`;
                return <tr key={loan.bookingId}>
                  <td><b>{loan.bookingCode}</b></td>
                  <td><div>{loan.guestName}</div><small>{loan.guestPhone}</small></td>
                  <td><div>{loan.courtName}</div><small>{localTime(loan.startAt)} – {localTime(loan.endAt).slice(0, 5)}</small></td>
                  <td><div className="loan-items-list">{loan.items.map(i => <span key={i.id} className="loan-item-tag">{i.productName} × {i.quantity}</span>)}</div></td>
                  <td><span className="badge">{bookingStatusLabel(loan.bookingStatus)}</span></td>
                  <td><button type="button" className="order-action order-action-complete" disabled={busy} onClick={() => markReturned(loan)}>{busy ? 'Đang xử lý…' : 'Xác nhận đã trả'}</button></td>
                </tr>;
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>

    {modalTarget && <div className="product-modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget && !saving) setModalTarget(null); }}>
      <section role="dialog" aria-modal="true" aria-label={modalTarget === 'new' ? 'Thêm phụ kiện cho mượn' : `Sửa ${modalTarget.name}`} className="product-modal">
        <div className="product-modal-header">
          <h2>{modalTarget === 'new' ? 'Thêm phụ kiện cho mượn' : 'Sửa thông tin phụ kiện'}</h2>
          <button type="button" aria-label="Đóng" disabled={saving} onClick={() => setModalTarget(null)}><X size={20} strokeWidth={2.4}/></button>
        </div>
        <form onSubmit={saveModal} className="product-modal-form" style={{ marginTop: 18 }}>
          <label>Tên phụ kiện *<input required value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Ví dụ: Vợt Carbon Pro 16mm"/></label>
          <label>Loại phụ kiện *<select required value={form.categoryId} onChange={e => setForm({ ...form, categoryId: e.target.value })}>
            <option value="">Chọn danh mục</option>
            {gearCategories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select></label>
          <label>Thương hiệu *<input required value={form.brand} onChange={e => setForm({ ...form, brand: e.target.value })}/></label>
          <label>Biểu tượng *<input required value={form.emoji} onChange={e => setForm({ ...form, emoji: e.target.value })}/></label>
          {modalTarget === 'new' ? (
            <label>Mã SKU *<input required value={form.sku} onChange={e => setForm({ ...form, sku: e.target.value })} placeholder="Ví dụ: PK-001"/></label>
          ) : (
            <label>Mã SKU<input disabled readOnly value={form.sku}/></label>
          )}
          <label>Tổng số lượng cho mượn *<input required type="number" min={modalTarget === 'new' ? 0 : modalTarget.borrowedQty} step="1" value={form.totalStock} onChange={e => setForm({ ...form, totalStock: e.target.value })}/></label>
          <label>Giá tham khảo (VNĐ) *<input required type="number" min="1" step="1" value={form.price} onChange={e => setForm({ ...form, price: e.target.value })}/></label>
          <label>URL ảnh<input type="url" maxLength="500" value={form.imageUrl} onChange={e => setForm({ ...form, imageUrl: e.target.value })} placeholder="https://..."/></label>
          <label className="wide">Mô tả<textarea value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} placeholder="Mô tả thông số vợt, bóng…"/></label>
          {modalError && <p className="product-modal-error wide" role="alert">{modalError}</p>}
          <div className="product-modal-actions wide">
            {modalTarget !== 'new' && <button type="button" className="product-status-action delete" disabled={saving} onClick={() => setConfirmDelete(modalTarget)}><Trash2 size={15}/> Xóa phụ kiện</button>}
            <span/>
            <button type="button" className="btn outline" disabled={saving} onClick={() => setModalTarget(null)}>Hủy</button>
            <button type="submit" className="btn primary" disabled={saving || !hasChanges}>{saving ? 'Đang lưu…' : modalTarget === 'new' ? 'Thêm phụ kiện' : 'Lưu thay đổi'}</button>
          </div>
        </form>
      </section>
    </div>}

    {confirmDelete && <div className="product-confirm-backdrop" onMouseDown={e => { if (e.target === e.currentTarget && !saving) setConfirmDelete(null); }}>
      <div className="product-confirm delete" role="alertdialog" aria-modal="true" aria-label="Xác nhận xóa phụ kiện">
        <div className="product-confirm-body">
          <span className="product-confirm-icon" aria-hidden="true"><Trash2 size={18} strokeWidth={2.2}/></span>
          <div>
            <strong>Xóa phụ kiện “{confirmDelete.name}”?</strong>
            <p>Phụ kiện sẽ bị xóa khỏi kho cho mượn và trang cửa hàng. Không thể khôi phục sau khi xóa.</p>
          </div>
        </div>
        <div className="product-confirm-actions">
          <button type="button" className="btn outline" disabled={saving} onClick={() => setConfirmDelete(null)}>Hủy</button>
          <button type="button" className="btn danger" disabled={saving} onClick={executeDelete}>{saving ? 'Đang xóa…' : 'Xác nhận'}</button>
        </div>
      </div>
    </div>}

    {toast && <div className="product-toast" role="status" aria-live="polite">
      <span className="product-toast-icon" aria-hidden="true"><CheckCircle2 size={20}/></span>
      <span className="product-toast-message">{toast}</span>
      <button type="button" className="product-toast-close" aria-label="Đóng thông báo" onClick={() => setToast('')}><X size={17}/></button>
    </div>}
  </div>;
}
