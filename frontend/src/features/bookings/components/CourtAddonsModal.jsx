import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Coffee, Minus, Plus, Search, Sparkles, X } from 'lucide-react';
import { productApi } from '../../products/api/productApi';
import ProductPhoto from '../../products/components/ProductPhoto';
import { money } from '../../../shared/utils/format';
import './CourtAddonsModal.css';

function classifyProduct(product) {
  const cat = (product.category || '').toLowerCase();
  const name = (product.name || '').toLowerCase();
  if (cat.includes('trang phục') || cat.includes('quần') || cat.includes('áo')) return 'EXCLUDE';
  if (cat.includes('nước')) return 'DRINK';
  if (cat.includes('vợt') || cat.includes('phụ kiện') || name.includes('vợt') || name.includes('bóng') || name.includes('banh')) return 'GEAR';
  return 'EXCLUDE';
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
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [tab, setTab] = useState('ALL');
  const [keyword, setKeyword] = useState('');
  const [quantities, setQuantities] = useState({});

  useEffect(() => {
    if (!isOpen) return undefined;
    const initialMap = {};
    initialSelected.forEach(item => {
      if (item.variantId && item.quantity > 0) initialMap[item.variantId] = item.quantity;
    });
    setQuantities(initialMap);
    setTab('ALL');
    setKeyword('');
    setLoadError('');
    setLoading(true);
    let active = true;
    productApi.list()
      .then(data => {
        if (!active) return;
        const filtered = data
          .filter(p => p.active && p.stock > 0 && classifyProduct(p) !== 'EXCLUDE')
          .sort((a, b) => {
            const rank = p => (classifyProduct(p) === 'DRINK' ? 0 : 1);
            return rank(a) - rank(b);
          });
        setProducts(filtered);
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
    return products.filter(p => {
      const group = classifyProduct(p);
      if (tab === 'DRINK' && group !== 'DRINK') return false;
      if (tab === 'GEAR' && group !== 'GEAR') return false;
      return !q || `${p.name} ${p.brand} ${p.sku}`.toLowerCase().includes(q);
    });
  }, [products, tab, keyword]);

  const selectedItems = useMemo(() => {
    const items = [];
    for (const product of products) {
      const group = classifyProduct(product);
      const kind = group === 'GEAR' ? 'LOAN' : 'PURCHASE';
      const variants = product.variants?.filter(v => v.active) || [];
      const v = variants[0] || { id: product.variantId, price: product.price, sku: product.sku, stock: product.stock };
      const qty = quantities[v.id] || 0;
      if (qty > 0) {
        const unitPrice = kind === 'LOAN' ? 0 : Number(v.price ?? product.price);
        items.push({
          variantId: v.id,
          productName: product.name,
          sku: v.sku,
          kind,
          unitPrice,
          quantity: qty,
          imageUrl: v.imageUrl || product.imageUrl,
          lineTotal: unitPrice * qty,
        });
      }
    }
    return items;
  }, [products, quantities]);

  const purchaseItems = selectedItems.filter(i => i.kind === 'PURCHASE');
  const loanItems = selectedItems.filter(i => i.kind === 'LOAN');
  const purchaseCount = purchaseItems.reduce((sum, i) => sum + i.quantity, 0);
  const loanCount = loanItems.reduce((sum, i) => sum + i.quantity, 0);
  const purchaseTotal = purchaseItems.reduce((sum, i) => sum + i.lineTotal, 0);

  if (!isOpen) return null;

  function adjust(variantId, maxStock, delta) {
    if (busy) return;
    setQuantities(current => {
      const nextQty = Math.min(maxStock, Math.max(0, (current[variantId] || 0) + delta));
      const next = { ...current };
      if (nextQty <= 0) delete next[variantId];
      else next[variantId] = nextQty;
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
            {visible.map(product => {
              const isGear = classifyProduct(product) === 'GEAR';
              const variant = product.variants?.find(v => v.active) || { id: product.variantId, price: product.price, stock: product.stock, sku: product.sku };
              const stock = variant.stock ?? product.stock;
              const qty = quantities[variant.id] || 0;
              return (
                <article key={product.id} className={`addons-card${qty > 0 ? ' selected' : ''}`}>
                  <ProductPhoto src={variant.imageUrl || product.imageUrl} alt={product.name} className="addons-photo"/>
                  <div className="addons-info">
                    <small>{isGear ? 'Vợt & Bóng · Mượn tại sân' : product.category}</small>
                    <strong>{product.name}</strong>
                    <div className="addons-meta">
                      {isGear ? <span className="addons-loan-badge"><Sparkles size={11}/> Mượn miễn phí</span> : <b>{money(variant.price ?? product.price)}</b>}
                      <span>Còn {stock}</span>
                    </div>
                  </div>
                  <div className="addons-stepper">
                    <button type="button" disabled={busy || qty <= 0} onClick={() => adjust(variant.id, stock, -1)} aria-label={`Giảm ${product.name}`}><Minus size={14}/></button>
                    <span>{qty}</span>
                    <button type="button" disabled={busy || qty >= stock} onClick={() => adjust(variant.id, stock, 1)} aria-label={`Tăng ${product.name}`}><Plus size={14}/></button>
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
