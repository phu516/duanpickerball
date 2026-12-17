import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, CheckCircle2, ShoppingBag, X, Search, SlidersHorizontal, ArrowUpRight, PackageOpen, ChevronLeft, ChevronRight } from 'lucide-react';
import { cachedApi, getCached } from '../../../shared/api/apiClient';
import { isOnsiteOnlyProduct, subscribeProductsChanged } from '../api/productApi';
import { useCart } from '../../../app/providers';
import { money } from '../../../shared/utils/format';
import ProductGallery from '../components/ProductGallery';
import { availableVariants, catalogProducts, firstVariant, productImages } from '../catalog';
import OnsitePaymentModal from '../components/OnsitePaymentModal';
import TournamentPromotion from '../../tournament/TournamentPromotion';
import './ProductsPage.css';

export default function ProductsPage({ featured = false }) {
  const [products, setProducts] = useState(() => getCached('/products') ?? []);
  const [category, setCategory] = useState('Tất cả');
  const [keyword, setKeyword] = useState('');
  const [sort, setSort] = useState('recommended');
  const [inStock, setInStock] = useState(false);
  const [page, setPage] = useState(1);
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
  const categories = ['Tất cả', ...new Set(products.filter(item => item.active).map(item => item.category))];
  const visible = useMemo(() => catalogProducts(products, { category, keyword, sort, inStock }), [products, category, keyword, sort, inStock]);
  const pageCount = Math.max(1, Math.ceil(visible.length / 12));
  const currentPage = Math.min(page, pageCount);
  const pageItems = featured ? visible.slice(0, 4) : visible.slice((currentPage - 1) * 12, currentPage * 12);
  const heroProduct = products.find(item => item.active && item.imageUrl && item.category?.toLowerCase().includes('vợt'));
  useEffect(() => setPage(1), [category, keyword, sort, inStock]);
  function resetFilters() { setCategory('Tất cả'); setKeyword(''); setInStock(false); setSort('recommended'); }
  async function onAdd(item, variantId) {
    setMessage('');
    try { await add(variantId, item.name, 1, item.variants?.find(variant => variant.id === Number(variantId)) || item); }
    catch (error) { setMessage(error.message); throw error; }
  }
  return <section className={featured ? 'container section home-featured shop-store shop-featured' : 'container section shop-store'}>
    {!featured && <header className="shop-hero">
      <div className="shop-hero-copy"><span className="eyebrow">PICKLEZONE / THE COURT EDIT</span><h1>Chọn đúng đồ.<br/><span>Chơi hết mình.</span></h1><p>Từ cây vợt đầu tiên đến bộ đồ cho trận tiếp theo.<br/>Tìm trang bị hợp với cách bạn chơi.</p><a className="btn primary" href="#shop-catalog" onClick={event => { event.preventDefault(); document.getElementById('shop-catalog')?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' }); }}>Khám phá sản phẩm <ArrowUpRight size={18}/></a><div className="shop-hero-note"><span/> Sẵn sàng cho buổi chơi tiếp theo</div></div>
      <div className="shop-hero-visual" aria-hidden="true"><span className="shop-hero-orbit"/>{heroProduct && <img src={heroProduct.imageUrl} alt=""/>}<span className="shop-hero-word">PLAY<br/>YOUR WAY.</span><span className="shop-hero-tag">PICKLEBALL ESSENTIALS <ArrowUpRight size={15}/></span></div>
    </header>}
    <div className="section-heading shop-section-heading" id={featured ? undefined : 'shop-catalog'}>
      <div>
        <span className="eyebrow">{featured ? 'PICKLEZONE SHOP' : 'TRANG BỊ CỦA BẠN'}</span>
        <h2>{featured ? 'Mang phong độ ra sân.' : 'Cửa hàng pickleball'}</h2>
        <p>{featured ? 'Khám phá những lựa chọn cho buổi chơi tiếp theo.' : 'Vợt, trang phục, phụ kiện và thức uống tại sân.'}</p>
      </div>
      {featured && <a className="text-link" href="#/products">Xem cửa hàng <ArrowRight size={18} aria-hidden="true"/></a>}
    </div>
    {!featured && <TournamentPromotion compact/>}
    {!featured && <div className="shop-controls">
      <div className="shop-search"><Search size={18} aria-hidden="true"/><input aria-label="Tìm sản phẩm" value={keyword} onChange={e => setKeyword(e.target.value)} placeholder="Tìm tên sản phẩm, thương hiệu, SKU…"/>{keyword && <button type="button" aria-label="Xóa từ khóa" onClick={() => setKeyword('')}><X size={16}/></button>}</div>
      <nav className="shop-categories" aria-label="Danh mục sản phẩm">{categories.map(name => <button type="button" key={name} aria-pressed={category === name} onClick={() => setCategory(name)}>{name}</button>)}</nav>
      <div className="shop-results-toolbar"><span aria-live="polite"><strong>{visible.length}</strong> sản phẩm{category !== 'Tất cả' ? ` · ${category}` : ''}</span><div className="shop-sort-options"><label className="shop-stock-filter"><input type="checkbox" checked={inStock} onChange={e => setInStock(e.target.checked)}/> Còn hàng</label><label className="shop-sort"><SlidersHorizontal size={15}/><select aria-label="Sắp xếp sản phẩm" value={sort} onChange={e => setSort(e.target.value)}><option value="recommended">Mặc định</option><option value="price-low">Giá tăng dần</option><option value="price-high">Giá giảm dần</option><option value="name">Tên A → Z</option></select></label></div></div>
    </div>}
    {message && <p className="inline-message">{message}</p>}
    {loading && <div className="shop-skeletons" role="status" aria-label="Đang tải sản phẩm">{[0, 1, 2, 3].map(index => <div key={index}><i/><span/><span/></div>)}</div>}
    <div className="product-grid shop-product-grid">{pageItems.map(item => <ProductCard key={item.id} item={item} onAdd={onAdd} onPay={(product, variant) => setPayingTarget({ item: product, variant })}/>)}</div>
    {!loading && !visible.length && <div className="shop-empty"><PackageOpen size={38}/><h3>Chưa tìm thấy sản phẩm</h3><p>Thử tên khác hoặc chọn lại danh mục bạn muốn xem.</p><button type="button" className="btn outline" onClick={resetFilters}>Xóa bộ lọc</button></div>}
    {!featured && pageCount > 1 && <nav className="shop-pagination" aria-label="Trang sản phẩm"><button type="button" aria-label="Trang trước" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}><ChevronLeft size={18}/></button>{Array.from({ length: pageCount }, (_, index) => <button type="button" key={index} aria-label={`Trang ${index + 1}`} aria-current={currentPage === index + 1 ? 'page' : undefined} onClick={() => setPage(index + 1)}>{index + 1}</button>)}<button type="button" aria-label="Trang tiếp" disabled={currentPage === pageCount} onClick={() => setPage(currentPage + 1)}><ChevronRight size={18}/></button></nav>}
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
  const [added, setAdded] = useState(false);
  const addingRef = useRef(false);
  const onsiteOnly = isOnsiteOnlyProduct(item);
  async function addProduct() {
    if (addingRef.current || !item.active) return;
    addingRef.current = true; setAdding(true);
    try { await onAdd(item, selected.id); setAdded(true); }
    catch { /* The page and cart provider display the actionable error. */ }
    finally { addingRef.current = false; setAdding(false); }
  }
  const options = availableVariants(item);
  const [variantId, setVariantId] = useState(item.variantId);
  const selected = options.find(variant => variant.id === Number(variantId)) || firstVariant(item);
  const stock = selected?.stock ?? item.stock;
  useEffect(() => {
    if (!added) return undefined;
    const timer = window.setTimeout(() => setAdded(false), 1800);
    return () => window.clearTimeout(timer);
  }, [added]);
  return <article className="product-card shop-product-card" aria-label={item.name}>
    <div className="shop-card-media"><ProductGallery images={productImages(item, selected)} name={item.name} href={`#/products/${item.id}`}/>{stock < 1 && <span className="shop-out-label">Tạm hết hàng</span>}</div>
    <div className="product-body"><small className="shop-card-category">{item.brand} / {item.category}</small><h3><a href={`#/products/${item.id}`}>{item.name}</a></h3><p>{item.description}</p>
      {options.length > 1 && <select aria-label={`Phiên bản ${item.name}`} value={selected.id} onChange={event => { setVariantId(Number(event.target.value)); setAdded(false); }}>{options.map(variant => <option key={variant.id} value={variant.id}>{variant.label}</option>)}</select>}
      <div className="product-bottom"><strong>{money(selected?.price ?? item.price)}</strong><span className={`shop-card-stock${stock < 1 ? ' is-out' : ''}`}>{stock > 0 ? `Còn ${stock}` : 'Hết hàng'}</span></div>
      <button type="button" className={`shop-add${added ? ' is-added' : ''}`} onClick={onsiteOnly ? () => onPay(item, selected) : addProduct} aria-busy={adding} disabled={!item.active || !selected.active || adding || stock < 1} aria-label={`${onsiteOnly ? 'Thanh toán' : 'Thêm vào giỏ'} ${item.name}`}>{added ? <CheckCircle2 size={17}/> : <ShoppingBag size={17}/>}<span>{adding ? 'Đang thêm…' : added ? 'Đã thêm vào giỏ' : onsiteOnly ? 'Thanh toán tại sân' : 'Thêm vào giỏ'}</span>{!adding && !added && <ArrowUpRight size={16}/>}</button>
    </div>
  </article>;
}
