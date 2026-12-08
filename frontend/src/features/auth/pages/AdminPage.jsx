import { orderStatusLabel, fulfillmentLabel, paymentStatusLabel, paymentPurposeLabel, paymentProviderLabel } from '../../../shared/utils/labels';
import { useEffect, useRef, useState } from 'react';
import { api, apiUrl, prefetchApi, resetCsrf } from '../../../shared/api/apiClient';
import { adminBookingApi } from '../../bookings/api/adminBookingApi';
import { createBookingSync } from '../../bookings/bookingSync';
import BookingOperationsPanel from '../../bookings/BookingOperationsPanel';
import { productApi } from '../../products/api/productApi';
import { localTime, money } from '../../../shared/utils/format';
import CourtManagementPanel from './CourtManagementPanel';
import ProductImageEditor from './ProductImageEditor';
import TournamentAdmin from './TournamentAdmin';
import EloAdmin from '../../elo/EloAdmin';
import './AdminPage.css';

export default function AdminPage() {
  const [admin, setAdmin] = useState(false);
  const [credentials, setCredentials] = useState({ username: '', password: '' });
  const [tab, setTab] = useState('bookings');
  const [courts, setCourts] = useState([]);
  const [bookings, setBookings] = useState([]);
  const bookingSync = useRef(createBookingSync()).current;

  const [orders, setOrders] = useState([]);
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [payments, setPayments] = useState([]);

  const [productDraft, setProductDraft] = useState({ categoryId: '', name: '', brand: 'PickleZone', description: '', emoji: '🏓', imageUrl: '', sku: '', price: 100000, stock: 10 });
  const [productSearch, setProductSearch] = useState('');
  const [editingProduct, setEditingProduct] = useState(null);
  const [showProductForm, setShowProductForm] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => { api('/admin/me').then(() => { setAdmin(true); refresh(); }).catch(() => {}); }, []);
  useEffect(() => {
    if (!admin) return undefined;
    const verifySession = () => api('/admin/me').catch(error => {
      if (error.status === 401 || (error.status === 403 && error.code === 'ACCESS_DENIED')) {
        setAdmin(false);
        setMessage('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
      }
    });
    window.addEventListener('focus', verifySession);
    return () => window.removeEventListener('focus', verifySession);
  }, [admin]);

  useEffect(() => {
    if (!admin || tab !== 'payments') return undefined;
    let active = true;
    const loadPayments = () => api('/admin/payments')
      .then(items => { if (active) setPayments(items); })
      .catch(error => { if (active) setMessage(error.message); });
    loadPayments();
    const timer = window.setInterval(loadPayments, 20_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [admin, tab]);
  useEffect(() => {
    if (!admin) return undefined;
    let active = true;
    let running = false;
    let queued = false;
    async function loadBookings() {
      if (!active) return;
      if (running) { queued = true; return; }
      running = true;
      try {
        // The backend already selects bookings with a successful deposit.
        await bookingSync.load(() => api('/admin/bookings'), items => {
          if (active) setBookings(items);
        });
      } catch (error) { if (active) setMessage(error.message); }
      finally {
        running = false;
        if (queued && active) { queued = false; loadBookings(); }
      }
    }
    loadBookings();
    const stream = typeof EventSource === 'function'
      ? new EventSource(apiUrl('/admin/bookings/events'), { withCredentials: true }) : null;
    stream?.addEventListener('ready', loadBookings);
    stream?.addEventListener('bookings-changed', loadBookings);
    // Fallback also covers a missed event or services running on multiple instances.
    const timer = window.setInterval(loadBookings, 5000);
    window.addEventListener('focus', loadBookings);
    return () => {
      active = false;
      window.clearInterval(timer);
      stream?.close();
      window.removeEventListener('focus', loadBookings);
    };
  }, [admin]);

  async function refresh() {
    prefetchApi('/admin/courts/price-rules', 30_000);
    try {
      const [c, , o, p, cats, pay] = await Promise.all([
        api('/admin/courts'), bookingSync.load(() => api('/admin/bookings'), setBookings), api('/admin/orders'),
        api('/admin/products'), productApi.categories(), api('/admin/payments'),
      ]);
      setCourts(c); setOrders(o); setProducts(p); setCategories(cats); setPayments(pay);
    } catch (e) { setMessage(e.message); }
  }
  async function login(event) {
    event.preventDefault(); setMessage('');
    try {
      await api('/admin/auth/login', { method: 'POST', body: new URLSearchParams(credentials), form: true });
      resetCsrf('admin');
      await api('/admin/me');
      setAdmin(true); refresh();
    } catch (e) { setMessage(e.message); }
  }
  async function run(action) { try { await action(); await refresh(); setMessage('Đã cập nhật.'); } catch (e) { setMessage(e.message); } }
  async function runBookingAction(id, action, body) {
    let saved;
    await bookingSync.update(id, () => action === 'cancel' ? adminBookingApi.cancel(id, body.reason) : adminBookingApi[action](id, body), updated => {
      saved = updated;
      setBookings(current => current.map(item => item.id === updated.id ? updated : item));
      setMessage(`Đã ghi nhận phiếu ${updated.bookingCode}.`);
    });
    return saved;
  }
  async function addProduct(event) {
    event.preventDefault();
    await run(() => productApi.create({ ...productDraft, categoryId: Number(productDraft.categoryId),
      price: Number(productDraft.price), stock: Number(productDraft.stock),
      fulfillmentOptions: ['STORE_PICKUP', 'COURT_DELIVERY'] }));
  }
  async function saveProduct(event) {
    event.preventDefault();
    if (!editingProduct) { await addProduct(event); setShowProductForm(false); return; }
    const { item, variant } = editingProduct;
    await run(async () => {
      await productApi.update(item.id, { categoryId: Number(productDraft.categoryId), name: productDraft.name,
        brand: productDraft.brand, description: productDraft.description, emoji: productDraft.emoji,
        imageUrl: productDraft.imageUrl, active: item.active ?? true });
      if (variant) await productApi.updateVariant(variant.id, { label: variant.label, price: Number(productDraft.price), active: variant.active });
    });
    setShowProductForm(false); setEditingProduct(null);
  }
  function editProduct(item) {
    const category = categories.find(c => c.name === item.category);
    const variant = item.variants?.find(v => v.id === item.variantId) || item.variants?.[0];
    setEditingProduct({ item, variant });
    setProductDraft({ categoryId: String(category?.id || ''), name: item.name, brand: item.brand || '', description: item.description || '',
      emoji: item.emoji || '🏓', imageUrl: item.imageUrl || '', sku: variant?.sku || item.sku || '', price: variant?.price ?? item.price, stock: item.stock ?? 0 });
    setShowProductForm(true);
  }
  if (!admin) return <section className="container section narrow"><span className="eyebrow">KHU VỰC QUẢN LÝ</span><h1>Đăng nhập admin</h1><p>Đăng nhập bằng tài khoản quản trị để quản lý sân và đơn hàng.</p>{message && <p className="inline-message error">{message}</p>}<form className="detail-card form-stack" onSubmit={login}><label>Tài khoản<input autoComplete="username" value={credentials.username} onChange={e => setCredentials({ ...credentials, username: e.target.value })}/></label><label>Mật khẩu<input type="password" autoComplete="current-password" value={credentials.password} onChange={e => setCredentials({ ...credentials, password: e.target.value })}/></label><button className="btn primary">Đăng nhập</button></form></section>;
  return <section className="container section admin"><div className="section-heading"><div><span className="eyebrow">PICKLEZONE MANAGER</span><h1>Quản lý cửa hàng & sân</h1></div><button className="btn outline" onClick={() => run(async () => { await api('/admin/auth/logout', { method: 'POST' }); resetCsrf('admin'); setAdmin(false); })}>Đăng xuất</button></div>{message && <p className="inline-message">{message}</p>}
    <div className="stats"><div><b>{courts.length}</b><span>Sân</span></div><div><b>{bookings.length}</b><span>Phiếu</span></div><div><b>{orders.length}</b><span>Đơn</span></div><div><b>{products.length}</b><span>Sản phẩm</span></div></div>
    <div className="tabs">{[['bookings','Phiếu sân'],['courts','Sân & giá'],['orders','Đơn hàng'],['products','Sản phẩm'],['payments','Thanh toán'],['hero','Giải đấu'],['elo','Elo']].map(([key, label]) => <button key={key} className={tab === key ? 'active' : ''} onClick={() => setTab(key)}>{label}</button>)}</div>
    {tab === 'elo' && <EloAdmin/>}
    {tab === 'bookings' && <BookingOperationsPanel bookings={bookings} onAction={runBookingAction} onCancel={(booking, reason) => runBookingAction(booking.id, 'cancel', { reason })} isAdmin/>}
    {tab === 'courts' && <CourtManagementPanel courts={courts} onChanged={refresh}/>}
    {tab === 'hero' && <TournamentAdmin onSessionExpired={() => { setAdmin(false); setMessage('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'); }}/>}
    {tab === 'orders' && <div className="table-card"><h2>Đơn hàng</h2><div className="table-scroll"><table><thead><tr><th>Mã</th><th>Khách</th><th>Cách nhận</th><th>Tổng</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>{orders.map(item => <tr key={item.id}><td>{item.orderCode}</td><td>{item.guestName}</td><td>{fulfillmentLabel(item.fulfillmentMethod)}{item.courtName && ` · ${item.courtName}`}</td><td>{money(item.totalAmount)}</td><td><span className="badge">{orderStatusLabel(item.status)}</span></td><td className="actions-cell">{item.status === 'NEW' && <button onClick={() => run(() => api(`/admin/orders/${item.id}/confirm`, { method: 'POST' }))}>Xác nhận</button>}{item.status === 'CONFIRMED' && <button onClick={() => run(() => api(`/admin/orders/${item.id}/prepare`, { method: 'POST' }))}>Chuẩn bị</button>}{item.fulfillmentMethod === 'COURT_DELIVERY' && <button onClick={() => { const username = prompt('Tài khoản nhân viên:'); if (username) run(() => api(`/admin/orders/${item.id}/assign`, { method: 'POST', body: { username } })); }}>Giao nhân viên</button>}</td></tr>)}</tbody></table></div></div>}
    {tab === 'products' && <>
      <div className="table-card"><div className="product-admin-toolbar"><h2>Sản phẩm ({products.length})</h2><input aria-label="Tìm sản phẩm" placeholder="Tìm theo tên hoặc SKU" value={productSearch} onChange={e => setProductSearch(e.target.value)}/><button className="btn primary" onClick={() => {setEditingProduct(null); setProductDraft({ categoryId: '', name: '', brand: 'PickleZone', description: '', emoji: '🏓', imageUrl: '', sku: '', price: 100000, stock: 10 }); setShowProductForm(true);}}>+ Thêm sản phẩm</button></div><div className="table-scroll"><table><thead><tr><th>Ảnh</th><th>Tên</th><th>Danh mục</th><th>SKU</th><th>Giá</th><th>Còn</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>{products.filter(item => `${item.name} ${item.sku}`.toLowerCase().includes(productSearch.toLowerCase())).map(item => <tr key={item.id}><td>{item.imageUrl ? <img src={item.imageUrl} alt="" style={{ width: 54, height: 54, objectFit: 'cover', borderRadius: 8 }}/> : item.emoji}</td><td>{item.name}</td><td>{item.category}</td><td>{item.sku}</td><td>{money(item.price)}</td><td>{item.stock}</td><td>{item.active === false ? 'Ngừng bán' : 'Đang bán'}</td><td className="actions-cell"><button onClick={() => editProduct(item)}>Sửa</button><button onClick={() => {const active = item.active === false; if (window.confirm(`${active ? 'Mở bán lại' : 'Ngừng bán'} sản phẩm “${item.name}”?`)) run(() => productApi.setActive(item.id, active));}}>{item.active === false ? 'Mở bán' : 'Xóa'}</button></td></tr>)}</tbody></table></div></div>
      <ProductImageEditor products={products} onChanged={refresh}/>
      {showProductForm && <form className="detail-card form-grid" onSubmit={saveProduct}><h2>{editingProduct ? 'Sửa sản phẩm' : 'Thêm sản phẩm'}</h2><button type="button" onClick={() => setShowProductForm(false)}>Đóng</button><label>Danh mục<select required value={productDraft.categoryId} onChange={e => setProductDraft({ ...productDraft, categoryId: e.target.value })}><option value="">Chọn danh mục</option>{categories.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>{['name','brand','emoji',...(!editingProduct ? ['sku'] : [])].map(key => <label key={key}>{({name:'Tên sản phẩm',brand:'Thương hiệu',emoji:'Biểu tượng',sku:'SKU'})[key]}<input required value={productDraft[key]} onChange={e => setProductDraft({ ...productDraft, [key]: e.target.value })}/></label>)}<label>Mô tả<textarea value={productDraft.description} onChange={e => setProductDraft({...productDraft,description:e.target.value})}/></label><label>URL ảnh<input type="url" maxLength="500" value={productDraft.imageUrl} onChange={e => setProductDraft({ ...productDraft, imageUrl: e.target.value })}/></label><label>Giá<input required type="number" min="1" value={productDraft.price} onChange={e => setProductDraft({ ...productDraft, price: e.target.value })}/></label>{!editingProduct && <label>Tồn ban đầu<input required type="number" min="0" value={productDraft.stock} onChange={e => setProductDraft({ ...productDraft, stock: e.target.value })}/></label>}<button className="btn primary">Lưu sản phẩm</button></form>}
    </>}
    {tab === 'payments' && <div className="table-card"><h2>Giao dịch</h2><div className="table-scroll"><table><thead><tr><th>ID</th><th>Phiếu / đơn</th><th>Mục đích</th><th>Kênh</th><th>Số tiền</th><th>Trạng thái</th><th>Nhận tiền</th><th>Tham chiếu</th></tr></thead><tbody>{payments.map(item => <tr key={item.paymentId}><td>#{item.paymentId}</td><td>{item.bookingCode || item.orderCode || '—'}</td><td>{paymentPurposeLabel(item.purpose)}</td><td>{paymentProviderLabel(item.provider)}</td><td>{money(item.amount)}</td><td><span className="badge">{paymentStatusLabel(item.status)}</span></td><td>{item.paidAt ? localTime(item.paidAt) : '—'}</td><td>{item.providerReference || '—'}</td></tr>)}</tbody></table></div></div>}
  </section>;
}
