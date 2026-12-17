import { useEffect, useState } from 'react';
import { api } from '../../../shared/api/apiClient';
import { productApi } from '../../products/api/productApi';
import { money } from '../../../shared/utils/format';
import { AlertTriangle, CheckCircle2, Trash2, X } from 'lucide-react';
import './ProductManager.css';

const empty = { categoryId: '', name: '', brand: 'PickleZone', description: '', emoji: '🏓', imageUrl: '', sku: '', price: '', stock: 0, active: true, salesChannel: 'ONLINE', reason: '' };
const CHANNEL_OPTIONS = {
  ONSITE: ['STORE_PICKUP', 'COURT_DELIVERY'],
  ONLINE: ['HOME_DELIVERY'],
  BOTH: ['STORE_PICKUP', 'COURT_DELIVERY', 'HOME_DELIVERY'],
};
function channelFromOptions(options = []) {
  const hasHome = options.includes('HOME_DELIVERY');
  const hasOnsite = options.includes('STORE_PICKUP') || options.includes('COURT_DELIVERY');
  if (hasHome && hasOnsite) return 'BOTH';
  if (hasHome) return 'ONLINE';
  return 'ONSITE';
}
function channelLabel(options = []) {
  const channel = channelFromOptions(options);
  if (channel === 'ONLINE') return 'Bán online';
  if (channel === 'BOTH') return 'Tại sân & Online';
  return 'Tại sân';
}

export default function ProductManager({ products, categories, onChanged }) {
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState(null);
  const [draft, setDraft] = useState(empty);
  const [initialDraft, setInitialDraft] = useState(empty);
  const [variantId, setVariantId] = useState(null);
  const [inventory, setInventory] = useState([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [confirmAction, setConfirmAction] = useState(null);

  useEffect(() => {
    if (!success) return undefined;
    const timer = window.setTimeout(() => setSuccess(''), 5000);
    return () => window.clearTimeout(timer);
  }, [success]);

  useEffect(() => { api('/admin/inventory').then(setInventory).catch(() => {}); }, [products]);
  useEffect(() => {
    if (!selected) return undefined;
    const keydown = event => {
      if (event.key !== 'Escape') return;
      if (confirmAction) { if (!saving) setConfirmAction(null); return; }
      close();
    };
    document.addEventListener('keydown', keydown);
    return () => document.removeEventListener('keydown', keydown);
  }, [selected, draft, saving, confirmAction]);

  function open(item = null) {
    const variant = item?.variants?.[0];
    setSelected(item || 'new');
    setVariantId(variant?.id || null);
    const nextDraft = item ? { categoryId: String(categories.find(c => c.name === item.category)?.id || ''), name: item.name, brand: item.brand,
      description: item.description || '', emoji: item.emoji, imageUrl: item.imageUrl || '', sku: variant?.sku || item.sku,
      price: variant?.price || item.price, stock: inventory.find(i => i.variantId === variant?.id)?.onHand ?? item.stock,
      active: item.active, salesChannel: channelFromOptions(item.fulfillmentOptions), reason: '' } : { ...empty };
    setDraft(nextDraft);
    setInitialDraft(nextDraft);
    setError(''); setConfirmAction(null);
  }
  function close() { if (saving) return; setSelected(null); setError(''); setConfirmAction(null); }
  function changeVariant(id) {
    const variant = selected.variants.find(v => v.id === Number(id));
    const stock = inventory.find(i => i.variantId === variant.id);
    setVariantId(variant.id);
    setDraft(current => {
      const next = { ...current, sku: variant.sku, price: variant.price, stock: stock?.onHand ?? variant.stock, reason: '' };
      setInitialDraft(next);
      return next;
    });
  }
  const hasChanges = selected === 'new' || (
    String(draft.categoryId) !== String(initialDraft.categoryId) ||
    draft.name !== initialDraft.name ||
    draft.brand !== initialDraft.brand ||
    draft.description !== initialDraft.description ||
    draft.emoji !== initialDraft.emoji ||
    draft.imageUrl !== initialDraft.imageUrl ||
    Number(draft.price) !== Number(initialDraft.price) ||
    Number(draft.stock) !== Number(initialDraft.stock) ||
    Boolean(draft.active) !== Boolean(initialDraft.active) ||
    draft.salesChannel !== initialDraft.salesChannel
  );
  async function save(event) {
    event.preventDefault();
    if (selected !== 'new' && !hasChanges) return;
    setSaving(true); setError('');
    try {
      if (selected === 'new') {
        await productApi.create({ ...draft, categoryId: Number(draft.categoryId), price: Number(draft.price), stock: Number(draft.stock),
          fulfillmentOptions: CHANNEL_OPTIONS[draft.salesChannel || 'ONSITE'] });
      } else {
        const variant = selected.variants.find(v => v.id === variantId);
        const stock = inventory.find(i => i.variantId === variantId);
        const delta = Number(draft.stock) - (stock?.onHand ?? Number(draft.stock));
        if (delta && !draft.reason.trim()) throw new Error('Vui lòng ghi lý do điều chỉnh tồn kho.');
        if (stock && Number(draft.stock) < stock.reserved) throw new Error('Tồn kho không được thấp hơn số lượng đang giữ.');
        await productApi.update(selected.id, { categoryId: Number(draft.categoryId), name: draft.name, brand: draft.brand,
          description: draft.description, emoji: draft.emoji, imageUrl: draft.imageUrl, active: draft.active });
        if (draft.salesChannel !== initialDraft.salesChannel) {
          await productApi.updateFulfillment(selected.id, CHANNEL_OPTIONS[draft.salesChannel]);
        }
        await productApi.updateVariant(variant.id, { label: variant.label, price: Number(draft.price), active: variant.active });
        if (delta) await api('/admin/inventory/adjustments', { method: 'POST', body: { variantId, delta, reason: draft.reason.trim() } });
      }
      await onChanged();
      setSuccess(selected === 'new' ? `Đã thêm sản phẩm “${draft.name}” thành công.` : `Đã cập nhật sản phẩm “${draft.name}” thành công.`);
      setSelected(null);
    } catch (e) { setError(e.message); } finally { setSaving(false); }
  }
  async function toggleStatus() {
    setSaving(true); setError('');
    try {
      const message = selected.active ? `Đã ngừng bán sản phẩm “${selected.name}”.` : `Đã mở bán lại sản phẩm “${selected.name}”.`;
      await productApi.setActive(selected.id, !selected.active);
      await onChanged();
      setSuccess(message);
      setConfirmAction(null);
      setSelected(null);
    }
    catch (e) { setError(e.message); setConfirmAction(null); } finally { setSaving(false); }
  }
  async function deleteProduct() {
    setSaving(true); setError('');
    try {
      const message = `Đã xóa sản phẩm “${selected.name}” thành công.`;
      await productApi.remove(selected.id);
      await onChanged();
      setSuccess(message);
      setConfirmAction(null);
      setSelected(null);
    }
    catch (e) { setError(e.message); setConfirmAction(null); } finally { setSaving(false); }
  }
  const rows = products.filter(item => `${item.name} ${item.sku}`.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));
  return <div className="table-card product-manager">
    <h2>Sản phẩm</h2>
    <div className="product-manager-toolbar"><input aria-label="Tìm sản phẩm" placeholder="Tìm theo tên hoặc SKU" value={search} onChange={e => setSearch(e.target.value)}/><button className="btn primary" onClick={() => open()}>+ Thêm sản phẩm</button></div>
    <div className="table-scroll"><table><thead><tr><th>Ảnh</th><th>Tên</th><th>Danh mục</th><th>Luồng bán</th><th>SKU</th><th>Giá</th><th>Còn</th><th>Trạng thái</th></tr></thead><tbody>{rows.map(item => <tr key={item.id}><td>{item.imageUrl ? <img src={item.imageUrl} alt="" className="product-manager-thumb"/> : item.emoji}</td><td><button className="product-name-button" onClick={() => open(item)}>{item.name}</button></td><td>{item.category}</td><td>{channelLabel(item.fulfillmentOptions)}</td><td>{item.sku}</td><td>{money(item.price)}</td><td>{item.stock}</td><td>{item.active ? 'Đang bán' : 'Ngừng bán'}</td></tr>)}</tbody></table></div>
    {selected && <div className="product-modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) close(); }}><section role="dialog" aria-modal="true" aria-label={selected === 'new' ? 'Thêm sản phẩm' : `Chi tiết ${selected.name}`} className="product-modal"><div className="product-modal-header"><h2>{selected === 'new' ? 'Thêm sản phẩm' : 'Chi tiết sản phẩm'}</h2><button type="button" aria-label="Đóng" onClick={close}><X size={20} strokeWidth={2.4}/></button></div>
      {selected !== 'new' && <div className="product-modal-identity">{selected.imageUrl && <img src={selected.imageUrl} alt=""/>}<div><strong>{selected.name}</strong><small>{draft.sku}</small></div></div>}
      <form onSubmit={save} className="product-modal-form"><label>Tên sản phẩm<input required value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })}/></label><label>Danh mục<select required value={draft.categoryId} onChange={e => { const nextCatId = e.target.value; const cat = categories.find(c => String(c.id) === nextCatId); setDraft({ ...draft, categoryId: nextCatId, ...(selected === 'new' && cat ? { salesChannel: cat.name.toLowerCase().includes('nước') ? 'ONSITE' : 'ONLINE' } : {}) }); }}><option value="">Chọn danh mục</option>{categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label><label>Luồng bán hàng<select value={draft.salesChannel} onChange={e => setDraft({ ...draft, salesChannel: e.target.value })}><option value="ONSITE">Bán trực tiếp tại sân</option><option value="ONLINE">Bán hàng online (Giao về nhà)</option><option value="BOTH">Cả tại sân &amp; Online</option></select></label><label>Thương hiệu<input required value={draft.brand} onChange={e => setDraft({ ...draft, brand: e.target.value })}/></label><label>Biểu tượng<input required value={draft.emoji} onChange={e => setDraft({ ...draft, emoji: e.target.value })}/></label><label className="wide">Mô tả<textarea value={draft.description} onChange={e => setDraft({ ...draft, description: e.target.value })}/></label><label className="wide">URL ảnh<input type="text" inputMode="url" maxLength="500" value={draft.imageUrl} onChange={e => setDraft({ ...draft, imageUrl: e.target.value })}/></label>
        {selected === 'new' ? <label>SKU<input required value={draft.sku} onChange={e => setDraft({ ...draft, sku: e.target.value })}/></label> : <label>Phiên bản<select value={variantId || ''} onChange={e => changeVariant(e.target.value)}>{selected.variants.map(v => <option key={v.id} value={v.id}>{v.label} · {v.sku}</option>)}</select></label>}
        <label>Giá bán<input required type="number" min="1" step="1" value={draft.price} onChange={e => setDraft({ ...draft, price: e.target.value })}/></label><label>Tồn thực tế<input required type="number" min="0" step="1" value={draft.stock} onChange={e => setDraft({ ...draft, stock: e.target.value })}/>{selected !== 'new' && (() => { const inv = inventory.find(i => i.variantId === variantId); return inv ? <small style={{ fontWeight: 500, color: '#587280', fontSize: 12 }}>Đang giữ cho đơn chờ: {inv.reserved} · Có thể bán trên web: {inv.available}</small> : null; })()}</label>
        {selected !== 'new' && <><label>Trạng thái<select value={String(draft.active)} onChange={e => setDraft({ ...draft, active: e.target.value === 'true' })}><option value="true">Đang bán</option><option value="false">Ngừng bán</option></select></label><label className="wide">Lý do điều chỉnh tồn kho<input value={draft.reason} onChange={e => setDraft({ ...draft, reason: e.target.value })} placeholder="Bắt buộc nếu thay đổi tồn"/></label></>}
        {error && <p className="product-modal-error wide" role="alert">{error}</p>}
        <div className="product-modal-actions wide">{selected !== 'new' && <><button type="button" className={selected.active ? 'product-status-action danger' : 'product-status-action'} disabled={saving} onClick={() => setConfirmAction('toggleStatus')}>{selected.active ? 'Ngừng bán' : 'Mở bán lại'}</button><button type="button" className="product-status-action delete" disabled={saving} onClick={() => setConfirmAction('delete')}><Trash2 size={15} strokeWidth={2.2}/> Xóa sản phẩm</button></>}<span/><button type="button" className="btn outline" onClick={close}>Hủy</button><button type="submit" className="btn primary" disabled={saving || !hasChanges}>{saving ? 'Đang lưu…' : 'Lưu thay đổi'}</button></div>
      </form></section></div>}
    {selected && confirmAction && <div className="product-confirm-backdrop" onMouseDown={e => { if (e.target === e.currentTarget && !saving) setConfirmAction(null); }}>
      <div className={`product-confirm ${confirmAction === 'delete' ? 'delete' : selected.active ? 'danger' : 'reopen'}`} role="alertdialog" aria-modal="true" aria-label={confirmAction === 'delete' ? 'Xác nhận xóa sản phẩm' : selected.active ? 'Xác nhận ngừng bán' : 'Xác nhận mở bán lại'}>
        <div className="product-confirm-body">
          <span className="product-confirm-icon" aria-hidden="true">{confirmAction === 'delete' ? <Trash2 size={18} strokeWidth={2.2}/> : <AlertTriangle size={18} strokeWidth={2.2}/>}</span>
          <div>
            <strong>{confirmAction === 'delete' ? `Xóa sản phẩm “${selected.name}”?` : selected.active ? `Ngừng bán “${selected.name}”?` : `Mở bán lại “${selected.name}”?`}</strong>
            <p>{confirmAction === 'delete' ? 'Sản phẩm sẽ bị xóa vĩnh viễn khỏi hệ thống và không thể khôi phục.' : selected.active ? 'Sản phẩm sẽ tạm ẩn khỏi cửa hàng. Lịch sử đơn hàng vẫn được giữ lại.' : 'Sản phẩm sẽ hiển thị trở lại để khách hàng đặt mua.'}</p>
          </div>
        </div>
        <div className="product-confirm-actions">
          <button type="button" className="btn outline" disabled={saving} onClick={() => setConfirmAction(null)}>Hủy</button>
          <button type="button" className={confirmAction === 'delete' || selected.active ? 'btn danger' : 'btn primary'} disabled={saving} onClick={confirmAction === 'delete' ? deleteProduct : toggleStatus}>{saving ? 'Đang xử lý…' : 'Xác nhận'}</button>
        </div>
      </div>
    </div>}
    {success && <div className="product-toast" role="status" aria-live="polite">
      <span className="product-toast-icon" aria-hidden="true"><CheckCircle2 size={20}/></span>
      <span className="product-toast-message">{success}</span>
      <button type="button" className="product-toast-close" aria-label="Đóng thông báo" onClick={() => setSuccess('')}><X size={17}/></button>
    </div>}
  </div>;
}
