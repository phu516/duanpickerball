import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Coffee, Minus, Plus, Search, Sparkles, X } from 'lucide-react';
import { api } from '../../../shared/api/apiClient';
import { productApi } from '../../products/api/productApi';
import ProductPhoto from '../../products/components/ProductPhoto';
import { money } from '../../../shared/utils/format';
import './CourtAddonsModal.css';

function isDrinkProduct(product) {
  const cat = (product.category || '').toLowerCase();
  return cat.includes('nước');
}

function itemKey(item) {
  return item.kind === 'LOAN' ? `loan-${item.loanAccessoryId}` : `drink-${item.variantId}`;
}

export default function CourtAddonsModal({
  isOpen,
  initialSelected = [],
  confirmLabel = 'Xác nhận chọn món',
  busy = false,
  error = '',
  onClose,
  onConfirm,
}) {
  const [catalog, setCatalog] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [tab, setTab] = useState('ALL');
  const [keyword, setKeyword] = useState('');
  const [quantities, setQuantities] = useState({});

  useEffect(() => {
    if (!isOpen) return undefined;
    const initialMap = {};
    initialSelected.forEach(item => {
      if (item.quantity > 0) {
        if (item.kind === 'LOAN' && item.loanAccessoryId) initialMap[`loan-${item.loanAccessoryId}`] = item.quantity;
        else if (item.variantId) initialMap[`drink-${item.variantId}`] = item.quantity;
      }
    });
    setQuantities(initialMap);
    setTab('ALL');
    setKeyword('');
    setLoadError('');
    setLoading(true);
    let active = true;
    Promise.all([productApi.list(), api('/public/loan-accessories')])
      .then(([productsData, loansData]) => {
        if (!active) return;
        const drinks = (productsData || [])
          .filter(p => p.active && p.stock > 0 && isDrinkProduct(p))
          .map(p => {
            const v = (p.variants?.filter(x => x.active) || [])[0]
              || { id: p.variantId, price: p.price, sku: p.sku, stock: p.stock };
            return {
              key: `drink-${v.id}`,
              group: 'DRINK',
              kind: 'PURCHASE',
              variantId: v.id,
              loanAccessoryId: null,
              name: p.name,
              brand: p.brand,
              category: p.category,
              sku: v.sku || p.sku,
              price: Number(v.price ?? p.price),
              stock: v.stock ?? p.stock,
              imageUrl: v.imageUrl || p.imageUrl,
            };
          });
        const loans = (loansData || [])
          .filter(a => a.availableQty > 0)
          .map(a => ({
            key: `loan-${a.id}`,
            group: 'GEAR',
            kind: 'LOAN',
            variantId: null,
            loanAccessoryId: a.id,
            name: a.name,
            brand: a.brand,
            category: a.category,
            sku: a.sku,
            price: 0,
            stock: a.availableQty,
            imageUrl: a.imageUrl,
          }));
        setCatalog([...drinks, ...loans]);
      })
      .catch(e => { if (active) setLoadError(e.message || 'Không tải được danh sách dịch vụ tại sân.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = event => { if (event.key === 'Escape' && !busy) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, busy, onClose]);

  const visible = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    return catalog.filter(item => {
      if (tab === 'DRINK' && item.group !== 'DRINK') return false;
      if (tab === 'GEAR' && item.group !== 'GEAR') return false;
      return !q || `${item.name} ${item.brand} ${item.sku}`.toLowerCase().includes(q);
    });
  }, [catalog, tab, keyword]);

  const selectedItems = useMemo(() => {
    const items = [];
    for (const entry of catalog) {
      const qty = quantities[entry.key] || 0;
      if (qty > 0) {
        items.push({
          variantId: entry.variantId,
          loanAccessoryId: entry.loanAccessoryId,
          productName: entry.name,
          sku: entry.sku,
          kind: entry.kind,
          unitPrice: entry.price,
          quantity: qty,
          imageUrl: entry.imageUrl,
          lineTotal: entry.price * qty,
        });
      }
    }
    return items;
  }, [catalog, quantities]);

  const purchaseItems = selectedItems.filter(i => i.kind === 'PURCHASE');
  const loanItems = selectedItems.filter(i => i.kind === 'LOAN');
  const purchaseCount = purchaseItems.reduce((sum, i) => sum + i.quantity, 0);
  const loanCount = loanItems.reduce((sum, i) => sum + i.quantity, 0);
  const purchaseTotal = purchaseItems.reduce((sum, i) => sum + i.lineTotal, 0);

  if (!isOpen) return null;

  function adjust(key, maxStock, delta) {
    if (busy) return;
    setQuantities(current => {
      const nextQty = Math.min(maxStock, Math.max(0, (current[key] || 0) + delta));
      const next = { ...current };
      if (nextQty <= 0) delete next[key];
      else next[key] = nextQty;
      return next;
    });
  }

  return createPortal(
    <div className="addons-backdrop" onMouseDown={e => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <section className="addons-modal" role="dialog" aria-modal="true" aria-label="Chọn thức uống và mượn vợt bóng tại sân">
        <header className="addons-header">
          <div>
            <span className="eyebrow"><Coffee size={13}/> DỊCH VỤ TẠI SÂN</span>
            <h2>Thức uống &amp; Mượn vợt, bóng</h2>
            <p>Thức uống tính chung vào bill trả sân · Vợt &amp; bóng cho mượn miễn phí khi chơi.</p>
          </div>
          <button type="button" className="addons-close" aria-label="Đóng" disabled={busy} onClick={onClose}><X size={19}/></button>
        </header>

        <div className="addons-toolbar">
          <div className="addons-search">
            <Search size={16}/>
            <input value={keyword} onChange={e => setKeyword(e.target.value)} placeholder="Tìm nước uống, vợt pickleball, bóng…"/>
          </div>
          <div className="addons-chips">
            {[['ALL', 'Tất cả'], ['DRINK', 'Thức uống (Mua)'], ['GEAR', 'Vợt & Bóng (Mượn miễn phí)']].map(([key, label]) => (
              <button key={key} type="button" className={`addons-chip${tab === key ? ' active' : ''}`} onClick={() => setTab(key)}>{label}</button>
            ))}
          </div>
        </div>

        <div className="addons-body">
          {loading && <p className="addons-state" role="status">Đang tải danh sách dịch vụ…</p>}
          {loadError && <p className="inline-message error" role="alert">{loadError}</p>}
          {!loading && !loadError && !visible.length && <p className="addons-state">Không có thức uống hoặc vợt, bóng phù hợp.</p>}
          <div className="addons-grid">
            {visible.map(entry => {
              const isGear = entry.kind === 'LOAN';
              const qty = quantities[entry.key] || 0;
              return (
                <article key={entry.key} className={`addons-card${qty > 0 ? ' selected' : ''}`}>
                  <ProductPhoto src={entry.imageUrl} alt={entry.name} className="addons-photo"/>
                  <div className="addons-info">
                    <small>{isGear ? 'Vợt & Bóng · Mượn tại sân' : entry.category}</small>
                    <strong>{entry.name}</strong>
                    <div className="addons-meta">
                      {isGear ? <span className="addons-loan-badge"><Sparkles size={11}/> Mượn miễn phí</span> : <b>{money(entry.price)}</b>}
                      <span>Còn {entry.stock}</span>
                    </div>
                  </div>
                  <div className="addons-stepper">
                    <button type="button" disabled={busy || qty <= 0} onClick={() => adjust(entry.key, entry.stock, -1)} aria-label={`Giảm ${entry.name}`}><Minus size={14}/></button>
                    <span>{qty}</span>
                    <button type="button" disabled={busy || qty >= entry.stock} onClick={() => adjust(entry.key, entry.stock, 1)} aria-label={`Tăng ${entry.name}`}><Plus size={14}/></button>
                  </div>
                </article>
              );
            })}
          </div>
        </div>

        {error && <p className="inline-message error addons-error" role="alert">{error}</p>}

        <footer className="addons-footer">
          <div className="addons-total">
            <span>
              {purchaseCount === 0 && loanCount === 0 && 'Chưa chọn món nào'}
              {purchaseCount > 0 && `Thức uống: ${purchaseCount} món`}
              {purchaseCount > 0 && loanCount > 0 && ' · '}
              {loanCount > 0 && `Mượn: ${loanCount} vợt/bóng (Miễn phí)`}
            </span>
            <strong>{purchaseTotal > 0 ? money(purchaseTotal) : loanCount > 0 ? '0 ₫ (Mượn miễn phí)' : '0 ₫'}</strong>
          </div>
          <div className="addons-actions">
            <button type="button" className="btn outline" disabled={busy} onClick={onClose}>Đóng</button>
            <button type="button" className="btn primary" disabled={busy} onClick={() => onConfirm(selectedItems)}>
              {busy ? 'Đang cập nhật…' : confirmLabel}
            </button>
          </div>
        </footer>
      </section>
    </div>,
    document.body
  );
}
