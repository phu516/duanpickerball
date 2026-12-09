import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Coffee, Minus, Plus, Search, X } from 'lucide-react';
import { productApi } from '../../products/api/productApi';
import ProductPhoto from '../../products/components/ProductPhoto';
import { money } from '../../../shared/utils/format';
import './CourtAddonsModal.css';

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
  const [category, setCategory] = useState('Tất cả');
  const [keyword, setKeyword] = useState('');
  const [quantities, setQuantities] = useState({});

  useEffect(() => {
    if (!isOpen) return undefined;
    const initialMap = {};
    initialSelected.forEach(item => {
      if (item.variantId && item.quantity > 0) initialMap[item.variantId] = item.quantity;
    });
    setQuantities(initialMap);
    setCategory('Tất cả');
    setKeyword('');
    setLoadError('');
    setLoading(true);
    let active = true;
    productApi.list()
      .then(data => {
        if (!active) return;
        const sorted = [...data]
          .filter(p => p.active && p.stock > 0)
          .sort((a, b) => {
            const aDrink = a.category?.toLowerCase().includes('nước') ? 0 : 1;
            const bDrink = b.category?.toLowerCase().includes('nước') ? 0 : 1;
            return aDrink - bDrink;
          });
        setProducts(sorted);
      })
      .catch(e => { if (active) setLoadError(e.message || 'Không tải được danh sách thức uống.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = event => { if (event.key === 'Escape' && !busy) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, busy, onClose]);

  const categories = useMemo(
    () => ['Tất cả', ...new Set(products.map(p => p.category).filter(Boolean))],
    [products]
  );

  const visible = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    return products.filter(p => (category === 'Tất cả' || p.category === category)
      && (!q || `${p.name} ${p.brand} ${p.sku}`.toLowerCase().includes(q)));
  }, [products, category, keyword]);

  const selectedItems = useMemo(() => {
    const items = [];
    for (const product of products) {
      const variants = product.variants?.filter(v => v.active) || [];
      const v = variants[0] || { id: product.variantId, price: product.price, sku: product.sku, stock: product.stock, label: 'Mặc định' };
      const qty = quantities[v.id] || 0;
      if (qty > 0) {
        items.push({
          variantId: v.id,
          productName: product.name,
          sku: v.sku,
          unitPrice: Number(v.price ?? product.price),
          quantity: qty,
          imageUrl: v.imageUrl || product.imageUrl,
          lineTotal: Number(v.price ?? product.price) * qty,
        });
      }
    }
    return items;
  }, [products, quantities]);

  const totalCount = selectedItems.reduce((sum, i) => sum + i.quantity, 0);
  const totalAmount = selectedItems.reduce((sum, i) => sum + i.lineTotal, 0);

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
      <section className="addons-modal" role="dialog" aria-modal="true" aria-label="Chọn thức uống và vật dụng tại sân">
        <header className="addons-header">
          <div>
            <span className="eyebrow"><Coffee size={13}/> DỊCH VỤ TẠI SÂN</span>
            <h2>Chọn thức uống &amp; vật dụng</h2>
            <p>Cộng thẳng vào hóa đơn phiếu sân, thanh toán chung khi trả sân.</p>
          </div>
          <button type="button" className="addons-close" aria-label="Đóng" disabled={busy} onClick={onClose}><X size={19}/></button>
        </header>

        <div className="addons-toolbar">
          <div className="addons-search">
            <Search size={16}/>
            <input value={keyword} onChange={e => setKeyword(e.target.value)} placeholder="Tìm nước uống, bóng, quấn cán…"/>
          </div>
          <div className="addons-chips">
            {categories.map(cat => (
              <button key={cat} type="button" className={`addons-chip${category === cat ? ' active' : ''}`} onClick={() => setCategory(cat)}>{cat}</button>
            ))}
          </div>
        </div>

        <div className="addons-body">
          {loading && <p className="addons-state" role="status">Đang tải danh sách sản phẩm…</p>}
          {loadError && <p className="inline-message error" role="alert">{loadError}</p>}
          {!loading && !loadError && !visible.length && <p className="addons-state">Không có sản phẩm phù hợp còn hàng.</p>}
          <div className="addons-grid">
            {visible.map(product => {
              const variant = product.variants?.find(v => v.active) || { id: product.variantId, price: product.price, stock: product.stock, sku: product.sku };
              const stock = variant.stock ?? product.stock;
              const qty = quantities[variant.id] || 0;
              return (
                <article key={product.id} className={`addons-card${qty > 0 ? ' selected' : ''}`}>
                  <ProductPhoto src={variant.imageUrl || product.imageUrl} alt={product.name} className="addons-photo"/>
                  <div className="addons-info">
                    <small>{product.category}</small>
                    <strong>{product.name}</strong>
                    <div className="addons-meta">
                      <b>{money(variant.price ?? product.price)}</b>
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

        {(error) && <p className="inline-message error addons-error" role="alert">{error}</p>}

        <footer className="addons-footer">
          <div className="addons-total">
            <span>{totalCount > 0 ? `Đã chọn ${totalCount} món` : 'Chưa chọn món nào'}</span>
            <strong>{money(totalAmount)}</strong>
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
