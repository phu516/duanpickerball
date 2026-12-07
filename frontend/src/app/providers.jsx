import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { CheckCircle2, CircleAlert, X } from 'lucide-react';
import { cartApi } from '../features/cart/api/cartApi';
import './toast.css';
import { usePlayerAuth } from '../features/auth/PlayerAuthContext';
import { createOptimisticCart } from '../features/cart/optimisticCart';
import { navigate } from './router';

const CartContext = createContext(null);

export function AppProviders({ children }) {
  const { user } = usePlayerAuth();
  if (user === undefined) return <section className="container section" role="status">Đang kiểm tra tài khoản…</section>;
  return <AccountCartProvider key={user?.username || 'guest'}>{children}</AccountCartProvider>;
}

function AccountCartProvider({ children }) {
  const { user, sessionChanging } = usePlayerAuth();
  const [cart, updateCart] = useState([]);
  const [cartSyncing, setCartSyncing] = useState(false);
  const [cartBlocked, setCartBlocked] = useState(false);
  const [error, setError] = useState('');
  const changing = useRef(false);
  const store = useRef(null);
  if (!store.current) store.current = createOptimisticCart(cartApi, state => {
    updateCart(state.cart);
    setCartSyncing(state.syncing);
    setCartBlocked(state.blocked);
    setError(state.error);
  });
  const setCart = lines => store.current.replace(lines);
  const isCartPending = () => sessionChanging || changing.current || store.current.isPending();
  const [cartLoading, setCartLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const noticeTimer = useRef(null);
  useEffect(() => {
    if (!user) { setCartLoading(false); return; }
    if (sessionChanging) { store.current.cancelPending(); return; }
    let active = true;
    setCartLoading(true);
    store.current.refresh().catch(e => { if (active) setError(e.message); }).finally(() => { if (active) setCartLoading(false); });
    return () => { active = false; store.current.cancelPending(); };
  }, [sessionChanging]);
  useEffect(() => () => window.clearTimeout(noticeTimer.current), []);
  async function add(variantId, productName, quantity = 1, details = {}) {
    if (!user) {
      navigate(`/login?next=${encodeURIComponent(location.hash.slice(1) || '/products')}`);
      return;
    }
    if (sessionChanging || changing.current) throw new Error('Giỏ đang cập nhật. Vui lòng thử lại sau.');
    const existing = cart.find(line => line.variantId === Number(variantId));
    if (!existing && details.price === undefined) throw new Error('Vui lòng tải lại thông tin sản phẩm.');
    await store.current.submit({ itemId: `pending-${variantId}`, variantId: Number(variantId), productName,
      variantLabel: details.label || '', sku: details.sku || '', imageUrl: details.imageUrl,
      unitPrice: details.price ?? existing?.unitPrice, available: details.stock ?? existing?.available }, quantity);
    setNotice(`Đã thêm ${productName || 'sản phẩm'} vào giỏ`);
    window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(''), 3600);
  }
  async function change(itemId, quantity) {
    if (isCartPending()) throw new Error('Vui lòng chờ giỏ hàng đồng bộ xong.');
    changing.current = true; setCartSyncing(true);
    try { setCart(quantity ? await cartApi.change(itemId, quantity) : await cartApi.remove(itemId)); }
    catch (failure) {
      // A failed response may follow a committed change. Reload before allowing checkout.
      await store.current.refresh().catch(() => {});
      throw failure;
    }
    finally { changing.current = false; setCartSyncing(false); }
  }
  async function refreshCart() {
    if (!user) return;
    try { await store.current.refresh(); }
    catch (failure) { setError(failure.message); }
  }
  return <CartContext.Provider value={{ cart: sessionChanging ? [] : cart, setCart, add, change, error: sessionChanging ? '' : error, setError, cartLoading: sessionChanging || cartLoading, cartSyncing: sessionChanging || cartSyncing, cartBlocked, isCartPending, refreshCart }}>
    {children}
    {!sessionChanging && error && <div className="shop-toast shop-toast-error" role="alert">
      <span className="shop-toast-icon"><CircleAlert size={20}/></span>
      <span className="shop-toast-message">{error}</span>
      <button type="button" className="shop-toast-close" aria-label="Đóng thông báo lỗi" onClick={() => setError('')}><X size={17}/></button>
    </div>}
    {!sessionChanging && notice && !error && <div className="shop-toast" role="status" aria-live="polite">
      <span className="shop-toast-icon"><CheckCircle2 size={20}/></span>
      <span className="shop-toast-message">{notice}{cartSyncing ? ', đang đồng bộ…' : ''}</span>
      <button type="button" className="shop-toast-close" aria-label="Đóng thông báo" onClick={() => setNotice('')}><X size={17}/></button>
    </div>}
  </CartContext.Provider>;
}

export const useCart = () => useContext(CartContext);
