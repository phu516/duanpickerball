import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, CheckCircle2, CreditCard, Minus, Plus, ShoppingBag, Truck, X } from 'lucide-react';
import { productApi, cachedProduct, isOnsiteOnlyProduct, subscribeProductsChanged } from '../api/productApi';
import { useCart } from '../../../app/providers';
import { money } from '../../../shared/utils/format';
import ProductGallery from '../components/ProductGallery';
import { firstVariant, productImages } from '../catalog';
import OnsitePaymentModal from '../components/OnsitePaymentModal';
import './ProductDetailPage.css';

const fulfillmentLabels = {
  HOME_DELIVERY: 'Giao tận nơi',
  COURT_DELIVERY: 'Giao đến sân',
  STORE_PICKUP: 'Nhận tại cửa hàng',
};

export default function ProductDetailPage({ id }) {
  const [product, setProduct] = useState(() => cachedProduct(id) || null);
  const [variantId, setVariantId] = useState(() => cachedProduct(id)?.variantId ?? null);
  const [quantity, setQuantity] = useState(1);
  const [loading, setLoading] = useState(() => !cachedProduct(id));
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);
  const [attemptedAdd, setAttemptedAdd] = useState(false);
  const [paying, setPaying] = useState(false);
  const [toast, setToast] = useState('');
  const addingRef = useRef(false);
  const { add, cartBlocked, error: cartError, refreshCart, cartSyncing } = useCart();
  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(''), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    let active = true;
    const cached = cachedProduct(id);
    setProduct(cached || null);
    setVariantId(cached?.variantId ?? null);
    setQuantity(1);
    setLoading(!cached);
    setError('');
    setAttemptedAdd(false);
    const loadDetail = () => {
      if (document.visibilityState === 'hidden') return;
      productApi.detail(id)
        .then(data => {
          if (!active) return;
          setProduct(data);
          setVariantId(current => data.variants?.some(variant => variant.active && variant.id === Number(current))
            ? current : data.variantId);
        })
        .catch(problem => { if (active) setError(problem.message || 'Không tìm thấy sản phẩm.'); })
        .finally(() => { if (active) setLoading(false); });
    };
    loadDetail();
    const unsubscribe = subscribeProductsChanged(loadDetail);
    const timer = window.setInterval(loadDetail, 30_000);
    window.addEventListener('focus', loadDetail);
    return () => {
      active = false;
      unsubscribe();
      window.clearInterval(timer);
      window.removeEventListener('focus', loadDetail);
    };
  }, [id]);

  const variants = useMemo(() => product?.variants?.filter(item => item.active) || [], [product]);
  const selected = product && (variants.find(item => item.id === Number(variantId)) || firstVariant(product));
  const stock = selected?.stock ?? 0;
  const onsiteOnly = isOnsiteOnlyProduct(product);

  async function addToCart() {
    if (addingRef.current || !product?.active) return;
    addingRef.current = true; setAdding(true);
    setAttemptedAdd(true);
    try {
      await add(selected.id, product.name, quantity, selected);
      setError('');
    } catch (problem) {
      setError(problem.message?.includes('(500)')
        ? 'Chưa thể cập nhật giỏ hàng. Vui lòng kiểm tra giỏ rồi thử lại.'
        : problem.message || 'Không thể thêm sản phẩm vào giỏ hàng.');
    } finally { addingRef.current = false; setAdding(false); }
  }

  if (loading) return <section className="container section product-detail-state"><p>Đang tải thông tin sản phẩm…</p></section>;
  if (error && !product) return <section className="container section product-detail-state"><p className="inline-message error">{error}</p><a className="btn outline" href="#/products"><ArrowLeft size={16}/> Quay lại cửa hàng</a></section>;

  return <section className="container section product-detail-page">
    <a href="#/products" className="product-detail-back"><ArrowLeft size={16}/> Cửa hàng</a>
    <div className="product-detail-layout">
      <div className="product-detail-gallery">
        <ProductGallery images={productImages(product, selected)} name={product.name} detail/>
        <div className="product-detail-photo-caption"><Check size={16}/> Ảnh sản phẩm từ danh mục PickleZone</div>
      </div>
      <div className="product-detail-info">
        <span className="eyebrow">{product.category}</span>
        <p className="product-detail-brand">{product.brand}</p>
        <h1>{product.name}</h1>
        <p className="product-detail-description">{product.description || 'Xem phiên bản và cách nhận hàng bên dưới.'}</p>
        <div className="product-detail-price">{money(selected?.price ?? product.price)}</div>
        <div className={`product-detail-stock${stock < 1 ? ' is-out' : ''}`}>
          <span className="product-stock-dot"/>{!product.active ? 'Ngừng bán' : stock > 0 ? `Còn ${stock} sản phẩm` : 'Tạm hết hàng'}
          {selected?.sku && <span className="product-detail-sku">SKU: {selected.sku}</span>}
        </div>

        {variants.length > 1 && <label className="product-detail-variant">Phiên bản
          <select value={selected.id ?? ''} onChange={event => { setVariantId(Number(event.target.value)); setQuantity(1); }}>
            {variants.map(variant => <option key={variant.id} value={variant.id}>{variant.label} · {variant.sku}</option>)}
          </select>
        </label>}

        <div className="product-detail-buy-row">
          <div className="product-detail-quantity" aria-label="Số lượng">
            <button type="button" onClick={() => setQuantity(value => Math.max(1, value - 1))} disabled={quantity <= 1} aria-label="Giảm số lượng"><Minus size={16}/></button>
            <span>{quantity}</span>
            <button type="button" onClick={() => setQuantity(value => Math.min(stock, value + 1))} disabled={quantity >= stock} aria-label="Tăng số lượng"><Plus size={16}/></button>
          </div>
          {onsiteOnly ? <button type="button" className="btn primary product-detail-add" onClick={() => setPaying(true)} disabled={!product.active || !stock}>
            <CreditCard size={18}/> Thanh toán
          </button> : <button type="button" className="btn primary product-detail-add" onClick={addToCart} disabled={!product.active || !stock || adding}>
            <ShoppingBag size={18}/> {adding ? 'Đang thêm…' : 'Thêm vào giỏ'}
          </button>}
        </div>
        {paying && <OnsitePaymentModal item={product} variant={selected} initialQuantity={quantity} onClose={() => setPaying(false)} onSuccess={(order, qty) => {
          setPaying(false);
          setToast(`Đã thanh toán ${qty} “${product.name}” (${order.orderCode}) thành công.`);
          productApi.detail(id).then(setProduct).catch(() => {});
        }}/>}
        {toast && <div className="shop-toast" role="status" aria-live="polite">
          <span className="shop-toast-icon"><CheckCircle2 size={20}/></span>
          <span className="shop-toast-message">{toast}</span>
          <button type="button" className="shop-toast-close" aria-label="Đóng thông báo" onClick={() => setToast('')}><X size={17}/></button>
        </div>}

        {attemptedAdd && (error || cartError || cartBlocked) && <div className="product-detail-cart-feedback" role="alert">
          <p>{error || 'Chưa thể xác nhận cập nhật giỏ hàng. Vui lòng kiểm tra giỏ trước khi thêm tiếp.'}</p>
          <button type="button" className="btn outline" disabled={adding || cartSyncing} onClick={async () => { setError(''); await refreshCart(); }}>Kiểm tra giỏ</button>
        </div>}

        <div className="product-detail-delivery">
          <div className="product-detail-delivery-icon"><Truck size={19}/></div>
          <div><b>Cách nhận hàng</b><p>{(product.fulfillmentOptions || []).map(method => fulfillmentLabels[method] || method).join(' · ') || 'Liên hệ cửa hàng để biết thêm'}</p></div>
        </div>
      </div>
    </div>
  </section>;
}
