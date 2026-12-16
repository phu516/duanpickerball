import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, CheckCircle2, ShoppingBag, X } from 'lucide-react';
import { cachedApi, getCached } from '../../../shared/api/apiClient';
import { isOnsiteOnlyProduct, subscribeProductsChanged } from '../api/productApi';
import { useCart } from '../../../app/providers';
import { money } from '../../../shared/utils/format';
import ProductPhoto from '../components/ProductPhoto';
import OnsitePaymentModal from '../components/OnsitePaymentModal';
import TournamentPromotion from '../../tournament/TournamentPromotion';
import './ProductsPage.css';

export default function ProductsPage({ featured = false }) {
  const [products, setProducts] = useState(() => getCached('/products') ?? []);
  const [category, setCategory] = useState('Tất cả');
  const [keyword, setKeyword] = useState('');
  const [message, setMessage] = useState('');
  const [toast, setToast] = useState('');
  const [payingTarget, setPayingTarget] = useState(null);
  const [loading, setLoading] = useState(() => !getCached('/products'));
  const { add } = useCart();
  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(''), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    let active = true;
    const loadProducts = (force = false) => {
      if (document.visibilityState === 'hidden') return;
      cachedApi('/products', {
        ttlMs: 30_000,
        force,
        onUpdate: data => { if (active) setProducts(data); },
      })
        .then(data => { if (active) setProducts(data); })
        .catch(error => { if (active) setMessage(error.message); })
        .finally(() => { if (active) setLoading(false); });
    };
    loadProducts();
    const refreshLatest = () => loadProducts(true);
    const unsubscribe = subscribeProductsChanged(refreshLatest);
    const timer = window.setInterval(refreshLatest, 30_000);
    window.addEventListener('focus', refreshLatest);
    return () => {
      active = false;
      unsubscribe();
      window.clearInterval(timer);
      window.removeEventListener('focus', refreshLatest);
    };
  }, []);
  const categories = ['Tất cả', ...new Set(products.map(item => item.category))];
  const visible = useMemo(() => products.filter(item => (category === 'Tất cả' || item.category === category)
    && `${item.name} ${item.brand}`.toLowerCase().includes(keyword.toLowerCase())), [products, category, keyword]);
  async function onAdd(item, variantId) {
    setMessage('');
    try { await add(variantId, item.name, 1, item.variants?.find(variant => variant.id === Number(variantId)) || item); }
    catch (error) { setMessage(error.message); }
  }
  return <section className={featured ? 'container section home-featured' : 'container section'}>
    {!featured && <div className="eyebrow">PICKLEZONE SHOP</div>}
    <div className="section-heading">
      <div>
        {featured ? <h2>Trang bị cho trận đấu</h2> : <h1>Cửa hàng pickleball</h1>}
        <p>Vợt, trang phục, phụ kiện và nước uống.</p>
      </div>
      {featured && <a className="text-link" href="#/products">Xem cửa hàng <ArrowRight size={18} aria-hidden="true"/></a>}
    </div>
    {!featured && <TournamentPromotion compact/>}
    {!featured && <div className="filter-row"><input value={keyword} onChange={e => setKeyword(e.target.value)} placeholder="Tìm sản phẩm…"/><div>{categories.map(name => <button key={name} className={category === name ? 'chip active' : 'chip'} onClick={() => setCategory(name)}>{name}</button>)}</div></div>}
    {message && <p className="inline-message">{message}</p>}
    {loading && <p role="status">Đang tải sản phẩm…</p>}
    <div className="product-grid">{(featured ? visible.slice(0, 4) : visible).map(item => <ProductCard key={item.id} item={item} onAdd={onAdd} onPay={(product, variant) => setPayingTarget({ item: product, variant })}/>)}</div>
    {payingTarget && <OnsitePaymentModal item={payingTarget.item} variant={payingTarget.variant} onClose={() => setPayingTarget(null)} onSuccess={(order, qty) => {
      setPayingTarget(null);
      setToast(`Đã thanh toán ${qty} “${payingTarget.item.name}” (${order.orderCode}) thành công.`);
      cachedApi('/products', { ttlMs: 30_000, force: true }).then(setProducts).catch(() => {});
    }}/>}
    {toast && <div className="shop-toast" role="status" aria-live="polite">
      <span className="shop-toast-icon"><CheckCircle2 size={20}/></span>
      <span className="shop-toast-message">{toast}</span>
      <button type="button" className="shop-toast-close" aria-label="Đóng thông báo" onClick={() => setToast('')}><X size={17}/></button>
    </div>}
  </section>;
}

function ProductCard({ item, onAdd, onPay }) {
  const [adding, setAdding] = useState(false);
  const addingRef = useRef(false);
  const onsiteOnly = isOnsiteOnlyProduct(item);
  async function addProduct() {
    if (addingRef.current || !item.active) return;
    addingRef.current = true; setAdding(true);
    try { await onAdd(item, variantId); }
    finally { addingRef.current = false; setAdding(false); }
  }
  const options = item.variants?.filter(variant => variant.active) || [];
  const [variantId, setVariantId] = useState(item.variantId);
  const selected = options.find(variant => variant.id === Number(variantId));
  const stock = selected?.stock ?? item.stock;
  return <article className="product-card"><a className="product-card-photo-link" href={`#/products/${item.id}`} aria-label={`Xem chi tiết ${item.name}`}><ProductPhoto src={selected?.imageUrl || item.imageUrl} alt={item.name}/></a><div className="product-body"><small>{item.brand} · {item.category}</small><h3><a href={`#/products/${item.id}`}>{item.name}</a></h3><p>{item.description}</p>{options.length > 1 && <select aria-label={`Phiên bản ${item.name}`} value={variantId} onChange={event => setVariantId(Number(event.target.value))}>{options.map(variant => <option key={variant.id} value={variant.id}>{variant.label}</option>)}</select>}<div className="product-bottom"><strong>{money(selected?.price ?? item.price)}</strong>{onsiteOnly ? <button type="button" className="icon-action" onClick={() => onPay(item, selected)} disabled={!item.active || stock < 1} title={!item.active ? 'Sản phẩm đã ngừng bán' : 'Thanh toán trực tiếp tại sân'} aria-label={`Thanh toán ${item.name}`}><ShoppingBag size={18}/></button> : <button className="icon-action" onClick={addProduct} aria-busy={adding} disabled={!item.active || adding || stock < 1} title={!item.active ? 'Sản phẩm đã ngừng bán' : adding ? 'Đang thêm…' : 'Thêm vào giỏ'}>{adding ? '…' : <ShoppingBag size={18}/>}</button>}</div><small>{!item.active ? 'Ngừng bán' : stock > 0 ? `Còn ${stock} sản phẩm` : 'Hết hàng'}</small><a className="product-detail-link" href={`#/products/${item.id}`}>Xem chi tiết <ArrowRight size={15}/></a></div></article>;
}
