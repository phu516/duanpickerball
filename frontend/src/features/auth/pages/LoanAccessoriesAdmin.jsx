import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { CheckCircle2, ClipboardList, Package, Plus, Save, Trash2, X } from 'lucide-react';
import { api } from '../../../shared/api/apiClient';
import { bookingStatusLabel } from '../../bookings/bookingLifecycle';
import { localTime } from '../../../shared/utils/format';
import './LoanAccessoriesAdmin.css';

const LOAN_CATEGORIES = ['Vợt pickleball', 'Bóng pickleball', 'Phụ kiện cho mượn'];
const normalizeSearch = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().trim();

const emptyDraft = {
  categoryName: LOAN_CATEGORIES[0],
  name: '',
  brand: 'PickleZone',
  description: '',
  emoji: '🏓',
  imageUrl: '',
  sku: '',
  totalStock: '20',
};

export default function LoanAccessoriesAdmin({ onChanged, receiptRequest=0, unreadCount=0, onReceiptsViewed }) {
  const [data, setData] = useState({ accessories: [], activeLoans: [] });
  const [drafts, setDrafts] = useState({});
  const [search, setSearch] = useState('');
  const [loanSearch, setLoanSearch] = useState('');
  const [section, setSection] = useState(receiptRequest>0?'loans':'products');
  const sectionId = useId();
  const editedStock = useRef({});
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState(emptyDraft);
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(null);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(''), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const load = useCallback(() => {
    api('/admin/loan-accessories')
      .then(res => {
        setData(res);
        setDrafts(() => {
          const next = {};
          for (const item of res.accessories) {
            next[item.id] = editedStock.current[item.id] ?? String(item.totalStock);
          }
          return next;
        });
        setError('');
      })
      .catch(e => setError(e.message || 'Không tải được dữ liệu phụ kiện mượn.'));
  }, []);

  useEffect(()=>{if(receiptRequest>0){setSection('loans');load();}},[receiptRequest,load]);
  useEffect(() => {
    load();
    const timer = window.setInterval(() => { if (document.visibilityState !== 'hidden') load(); }, 5000);
    window.addEventListener('focus', load);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', load);
    };
  }, [load]);

  useEffect(() => {
    if (!createOpen && !confirmDelete) return undefined;
    const onKey = event => {
      if (event.key !== 'Escape' || saving) return;
      if (confirmDelete) setConfirmDelete(null);
      else setCreateOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [createOpen, confirmDelete, saving]);

  function openCreate() {
    setForm({ ...emptyDraft, categoryName: LOAN_CATEGORIES[0] });
    setModalError('');
    setCreateOpen(true);
  }

  async function saveCreate(event) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setModalError('');
    try {
      await api('/admin/loan-accessories', {
        method: 'POST',
        body: {
          categoryName: form.categoryName.trim() || LOAN_CATEGORIES[0],
          name: form.name.trim(),
          brand: form.brand.trim(),
          description: form.description,
          emoji: form.emoji.trim() || '🏓',
          imageUrl: form.imageUrl.trim() || null,
          sku: form.sku.trim(),
          totalStock: Number(form.totalStock),
        },
      });
      setToast(`Đã thêm phụ kiện “${form.name.trim()}” thành công.`);
      setCreateOpen(false);
      load();
      onChanged?.();
    } catch (e) {
      setModalError(e.message || 'Không thể thêm phụ kiện.');
    } finally {
      setSaving(false);
    }
  }

  async function executeDelete() {
    if (!confirmDelete || saving) return;
    setSaving(true);
    setError('');
    try {
      await api(`/admin/loan-accessories/${confirmDelete.id}`, { method: 'DELETE' });
      setToast(`Đã xóa phụ kiện “${confirmDelete.name}” thành công.`);
      setConfirmDelete(null);
      load();
      onChanged?.();
    } catch (e) {
      setError(e.message || 'Không thể xóa phụ kiện này.');
      setConfirmDelete(null);
    } finally {
      setSaving(false);
    }
  }

  async function saveStock(item) {
    if (busyId !== null || saving) return;
    const input = String(drafts[item.id] ?? item.totalStock);
    const target = Number(input);
    if (!input.trim() || !Number.isInteger(target) || target < 0) {
      setError('Số lượng phải là số nguyên không âm.');
      return;
    }
    if (target < item.borrowedQty) {
      setError(`Tổng số lượng không được nhỏ hơn ${item.borrowedQty} phụ kiện khách đang mượn.`);
      return;
    }
    if (target === item.totalStock) {
      delete editedStock.current[item.id];
      setError('');
      setToast('Số lượng chưa thay đổi.');
      return;
    }
    setBusyId(`stock-${item.id}`); setError('');
    try {
      await api(`/admin/loan-accessories/${item.id}/stock`, {
        method: 'PATCH',
        body: { totalStock: target },
      });
      delete editedStock.current[item.id];
      setToast(`Đã cập nhật số lượng “${item.name}” thành ${target}.`);
      load();
      onChanged?.();
    } catch (e) {
      setError(e.message || 'Không thể cập nhật số lượng.');
    } finally {
      setBusyId(null);
    }
  }

  async function markReturned(loan) {
    if (busyId !== null || saving) return;
    setBusyId(`return-${loan.bookingId}`); setError('');
    try {
      await api(`/admin/loan-accessories/bookings/${loan.bookingId}/return`, { method: 'POST' });
      setToast(`Đã xác nhận trả phụ kiện cho phiếu ${loan.bookingCode}.`);
      load();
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
    normalizeSearch(`${item.name} ${item.sku} ${item.category}`).includes(normalizeSearch(search))
  );
  const filteredLoans = data.activeLoans.filter(loan =>
    normalizeSearch(`${loan.bookingCode} ${loan.guestName} ${loan.guestPhone}`).includes(normalizeSearch(loanSearch))
  );
  function switchSectionWithKeyboard(event) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === 'Home' ? 'products' : event.key === 'End' ? 'loans' : section === 'products' ? 'loans' : 'products';
    setSection(next);
    document.getElementById(`${sectionId}-${next}-tab`)?.focus();
  }

  return <div className="loan-admin">
    <div className="loan-admin-header">
      <div>
        <h2>Phụ kiện khách hàng mượn</h2>
        <p>Quản lý sản phẩm cho mượn và theo dõi phiếu mượn của khách hàng tại sân.</p>
      </div>
      {section === 'products' && <div className="loan-admin-head-actions">
        <button type="button" className="btn primary" onClick={openCreate}><Plus size={16}/> Thêm phụ kiện</button>
      </div>}
    </div>

    <div className="loan-stats-grid">
      <div className="loan-stat-card"><span>Tổng số lượng kho</span><b>{totalStock}</b></div>
      <div className="loan-stat-card is-borrowed"><span>Khách đang mượn</span><b>{totalBorrowed}</b></div>
      <div className="loan-stat-card is-available"><span>Còn lại sẵn sàng</span><b>{totalAvailable}</b></div>
      <div className="loan-stat-card"><span>Phiếu đang mượn</span><b>{data.activeLoans.length}</b></div>
    </div>

    {error && <p className="inline-message error" role="alert">{error}</p>}

    <div className="loan-section-tabs" role="tablist" aria-label="Quản lý phụ kiện cho mượn" onKeyDown={switchSectionWithKeyboard}>
      <button type="button" role="tab" id={`${sectionId}-products-tab`} aria-controls={`${sectionId}-products-panel`} aria-selected={section === 'products'} tabIndex={section === 'products' ? 0 : -1} onClick={() => setSection('products')}><Package size={17}/>Sản phẩm cho mượn<span>{data.accessories.length}</span></button>
      <button type="button" role="tab" id={`${sectionId}-loans-tab`} aria-controls={`${sectionId}-loans-panel`} aria-selected={section === 'loans'} tabIndex={section === 'loans' ? 0 : -1} onClick={() => {setSection('loans');if(unreadCount>0)onReceiptsViewed?.();}}><ClipboardList size={17}/>Phiếu mượn của khách hàng<span>{data.activeLoans.length}</span>{unreadCount>0 && <b className="admin-new-badge">{unreadCount} mới</b>}</button>
    </div>

    <div className="table-card loan-section-panel" role="tabpanel" id={`${sectionId}-products-panel`} aria-labelledby={`${sectionId}-products-tab`} hidden={section !== 'products'}>
      <div className="loan-table-toolbar">
        <h3>Sản phẩm cho mượn</h3>
        <input
          className="loan-search-input"
          type="search"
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
              const busy = busyId === `stock-${item.id}`;
              return <tr key={item.id}>
                <td><div className="loan-product-cell">{item.imageUrl ? <img src={item.imageUrl} alt=""/> : <span className="loan-emoji">{item.emoji || '🏓'}</span>}<strong>{item.name}</strong></div></td>
                <td>{item.category}</td>
                <td>{item.sku}</td>
                <td><input className="loan-stock-input" aria-label={`Tổng số lượng ${item.name} (${item.sku})`} type="number" min={item.borrowedQty} step="1" disabled={busy} value={drafts[item.id] ?? item.totalStock} onChange={e => { editedStock.current[item.id] = e.target.value; setDrafts(c => ({ ...c, [item.id]: e.target.value })); }}/></td>
                <td><span className="loan-pill borrowed">{item.borrowedQty}</span></td>
                <td><span className="loan-pill available">{item.availableQty}</span></td>
                <td>
                  <div className="orders-actions">
                    <button type="button" className="order-action order-action-primary" disabled={busyId !== null || saving} onClick={() => saveStock(item)}><Save size={13}/> {busy ? 'Đang lưu…' : 'Lưu'}</button>
                    <button type="button" className="order-action order-action-cancel" disabled={busyId !== null || saving} onClick={() => setConfirmDelete(item)}><Trash2 size={13}/> Xóa</button>
                  </div>
                </td>
              </tr>;
            })}
            {!filteredAccessories.length && <tr><td colSpan={7} className="loan-empty-cell">Chưa có phụ kiện phù hợp.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>

    <div className="table-card loan-section-panel" role="tabpanel" id={`${sectionId}-loans-panel`} aria-labelledby={`${sectionId}-loans-tab`} hidden={section !== 'loans'}>
      <div className="loan-table-toolbar"><h3>Phiếu mượn của khách hàng</h3><input type="search" className="loan-search-input loan-receipt-search" aria-label="Tìm phiếu mượn" placeholder="Mã phiếu, tên hoặc SĐT khách…" value={loanSearch} onChange={event => setLoanSearch(event.target.value)}/></div>
      {!data.activeLoans.length ? <p className="loan-empty">Hiện chưa có phiếu mượn đang hoạt động.</p> : (
        <div className="table-scroll">
          <table>
            <thead><tr><th>Mã phiếu</th><th>Khách hàng</th><th>Sân &amp; lịch</th><th>Phụ kiện đang mượn</th><th>Trạng thái phiếu</th><th>Thao tác</th></tr></thead>
            <tbody>
              {filteredLoans.map(loan => {
                const busy = busyId === `return-${loan.bookingId}`;
                return <tr key={loan.bookingId}>
                  <td><b>{loan.bookingCode}</b></td>
                  <td><div>{loan.guestName}</div><small>{loan.guestPhone}</small></td>
                  <td><div>{loan.courtName}</div><small>{localTime(loan.startAt)} – {localTime(loan.endAt).slice(0, 5)}</small></td>
                  <td><div className="loan-items-list">{loan.items.map(i => <span key={i.id} className="loan-item-tag">{i.productName} × {i.quantity}</span>)}</div></td>
                  <td><span className="badge">{bookingStatusLabel(loan.bookingStatus)}</span></td>
                  <td><button type="button" className="order-action order-action-complete" disabled={busyId !== null || saving} onClick={() => markReturned(loan)}>{busy ? 'Đang xử lý…' : 'Xác nhận đã trả'}</button></td>
                </tr>;
              })}
              {!filteredLoans.length && <tr><td colSpan={6} className="loan-empty-cell">Không tìm thấy phiếu mượn phù hợp.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </div>

    {createOpen && <div className="product-modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget && !saving) setCreateOpen(false); }}>
      <section role="dialog" aria-modal="true" aria-label="Thêm phụ kiện cho mượn" className="product-modal">
        <div className="product-modal-header">
          <h2>Thêm phụ kiện cho mượn</h2>
          <button type="button" aria-label="Đóng" disabled={saving} onClick={() => setCreateOpen(false)}><X size={20} strokeWidth={2.4}/></button>
        </div>
        <form onSubmit={saveCreate} className="product-modal-form" style={{ marginTop: 18 }}>
          <label>Tên phụ kiện *<input required value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Ví dụ: Vợt Carbon Pro 16mm"/></label>
          <label>Loại phụ kiện *<select required value={form.categoryName} onChange={e => setForm({ ...form, categoryName: e.target.value })}>
            {LOAN_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
          </select></label>
          <label>Thương hiệu *<input required value={form.brand} onChange={e => setForm({ ...form, brand: e.target.value })}/></label>
          <label>Biểu tượng *<input required value={form.emoji} onChange={e => setForm({ ...form, emoji: e.target.value })}/></label>
          <label>Mã SKU *<input required value={form.sku} onChange={e => setForm({ ...form, sku: e.target.value })} placeholder="Ví dụ: PK-001"/></label>
          <label>Tổng số lượng cho mượn *<input required type="number" min="0" step="1" value={form.totalStock} onChange={e => setForm({ ...form, totalStock: e.target.value })}/></label>
          <label className="wide">URL ảnh<input type="url" maxLength="500" value={form.imageUrl} onChange={e => setForm({ ...form, imageUrl: e.target.value })} placeholder="https://..."/></label>
          <label className="wide">Mô tả<textarea value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} placeholder="Mô tả thông số vợt, bóng…"/></label>
          {modalError && <p className="product-modal-error wide" role="alert">{modalError}</p>}
          <div className="product-modal-actions wide">
            <span/>
            <button type="button" className="btn outline" disabled={saving} onClick={() => setCreateOpen(false)}>Hủy</button>
            <button type="submit" className="btn primary" disabled={saving}>{saving ? 'Đang lưu…' : 'Thêm phụ kiện'}</button>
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
            <p>Phụ kiện sẽ bị xóa khỏi kho cho mượn. Không thể khôi phục sau khi xóa.</p>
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
