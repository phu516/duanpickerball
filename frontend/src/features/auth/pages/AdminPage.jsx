import { orderStatusLabel, fulfillmentLabel, paymentStatusLabel, paymentPurposeLabel, paymentProviderLabel } from '../../../shared/utils/labels';
import MainLayout from '../../../layouts/MainLayout';
import { useEffect, useRef, useState } from 'react';
import { api, apiUrl, prefetchApi, resetCsrf } from '../../../shared/api/apiClient';
import { adminBookingApi } from '../../bookings/api/adminBookingApi';
import { createBookingSync } from '../../bookings/bookingSync';
import BookingOperationsPanel from '../../bookings/BookingOperationsPanel';
import { notifyProductsChanged, productApi, subscribeProductsChanged } from '../../products/api/productApi';
import { localTime, money } from '../../../shared/utils/format';
import CourtManagementPanel from './CourtManagementPanel';
import ProductManager from './ProductManager';
import AdminAnalytics from './AdminAnalytics';
import LoanAccessoriesAdmin from './LoanAccessoriesAdmin';
import TournamentAdmin from './TournamentAdmin';
import EloAdmin from '../../elo/EloAdmin';
import OrderDeliveryActions from './OrderDeliveryActions';
import './AdminPage.css';
import useAdminNotifications from '../useAdminNotifications';
import { noticeLabels, noticeCounts } from '../adminNotifications';
import { Bell, X } from 'lucide-react';

export default function AdminPage() {
  const [admin, setAdmin] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [credentials, setCredentials] = useState({ username: '', password: '' });
  const [tab, setTab] = useState('bookings');
  const notices=useAdminNotifications(admin);
  const [loanReceiptRequest,setLoanReceiptRequest]=useState(0);
  const [courts, setCourts] = useState([]);
  const [bookings, setBookings] = useState([]);
  const bookingSync = useRef(createBookingSync()).current;

  const [orders, setOrders] = useState([]);
  const [orderFilter, setOrderFilter] = useState('all');
  const filteredOrders = orders.filter(order => {
    if (orderFilter === 'completed') return order.status === 'COMPLETED';
    if (orderFilter === 'cancelled') return order.status === 'CANCELLED';
    if (orderFilter === 'active') return !['COMPLETED', 'CANCELLED', 'EXPIRED'].includes(order.status);
    return true;
  });
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [payments, setPayments] = useState([]);
  const newestPayments = [...payments].sort((first, second) => {
    const timeDifference = new Date(second.createdAt).getTime() - new Date(first.createdAt).getTime();
    return (Number.isNaN(timeDifference) ? 0 : timeDifference) || Number(second.paymentId) - Number(first.paymentId);
  });
  const [busyOrderId, setBusyOrderId] = useState(null);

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
    if (!admin || !['products', 'orders'].includes(tab)) return undefined;
    let active = true;
    let running = false;
    const load = async () => {
      if (running || document.hidden) return;
      running = true;
      try {
        const items = await api('/admin/' + tab);
        if (active) (tab === 'products' ? setProducts : setOrders)(items);
      } catch (error) {
        if (active) setMessage(error.message);
      } finally {
        running = false;
      }
    };
    load();
    const unsubscribe = subscribeProductsChanged(load);
    const timer = window.setInterval(load, 30_000);
    window.addEventListener('focus', load);
    return () => {
      active = false;
      unsubscribe();
      window.clearInterval(timer);
      window.removeEventListener('focus', load);
    };
  }, [admin, tab]);
  useEffect(() => {
    if (!admin || tab !== 'bookings') return undefined;
    let active = true;
    let running = false;
    let queued = false;
    async function loadBookings() {
      if (!active || document.hidden) return;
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
    const timer = window.setInterval(loadBookings, 30_000);
    window.addEventListener('focus', loadBookings);
    return () => {
      active = false;
      window.clearInterval(timer);
      stream?.close();
      window.removeEventListener('focus', loadBookings);
    };
  }, [admin, tab]);

  async function openNotices(kind) {
    const displayed=notices.items.filter(item=>item.kind===kind);
    setTab(kind);
    if(kind==='orders') setOrderFilter('all');
    if(kind==='loans') setLoanReceiptRequest(value=>value+1);
    try {
      if(kind==='bookings') {
        await bookingSync.load(()=>api('/admin/bookings'),setBookings);
        if(displayed.some(item=>bookingSync.isPending(item.groupId))) return;
      } else if(kind==='orders') setOrders(await api('/admin/orders'));
      else if(kind==='loans') await api('/admin/loan-accessories');
      if(displayed.length) await notices.markRead(displayed);
    }catch(error){setMessage(error.message);}
  }
  function selectTab(key) {
    if(notices.counts[key]>0) {void openNotices(key);return;}
    setTab(key);
  }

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
      setCredentials({ username: '', password: '' });
      setAdmin(true); refresh();
    } catch (e) { setMessage(e.message); }
  }
  async function logoutAdmin() {
    if (loggingOut) return;
    setLoggingOut(true);
    setMessage('');
    try {
      await api('/admin/auth/logout', { method: 'POST' });
      resetCsrf('admin');
      setAdmin(false);
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoggingOut(false);
    }
  }
  async function run(action) { try { await action(); await refresh(); notifyProductsChanged(); setMessage('Đã cập nhật.'); } catch (e) { setMessage(e.message); } }
  async function runOrderAction(id, actionPath, body) {
    if (busyOrderId !== null) return;
    setBusyOrderId(id);
    setMessage('');
    try {
      const updated = await api(`/admin/orders/${id}/${actionPath}`, {
        method: 'POST',
        ...(body ? { body } : {}),
      });
      setOrders(current => current.map(item => item.id === updated.id ? updated : item));
      setMessage(`Đã cập nhật đơn ${updated.orderCode}.`);
      notifyProductsChanged();
      api('/admin/payments').then(setPayments).catch(() => {});
      api('/admin/products').then(setProducts).catch(() => {});
    } catch (e) {
      setMessage(e.message);
      if (body?.reason !== undefined) throw e;
    } finally {
      setBusyOrderId(null);
    }
  }
  async function runBookingAction(id, action, body) {
    let saved;
    await bookingSync.update(id, () => action === 'cancel' ? adminBookingApi.cancel(id, body.reason) : adminBookingApi[action](id, body), updated => {
      saved = updated;
      setBookings(current => current.map(item => item.id === updated.id ? updated : item));
      setMessage(`Đã ghi nhận phiếu ${updated.bookingCode}.`);
      if (['complete', 'cancel', 'noShow'].includes(action)) {
        notifyProductsChanged();
        api('/admin/products').then(setProducts).catch(() => {});
      }
    });
    return saved;
  }
  if (!admin) return <MainLayout adminArea><section className="container section narrow"><span className="eyebrow">KHU VỰC QUẢN LÝ</span><h1>Đăng nhập admin</h1><p>Đăng nhập bằng tài khoản quản trị để quản lý sân và đơn hàng.</p>{message && <p className="inline-message error">{message}</p>}<form className="detail-card form-stack" onSubmit={login}><label>Tài khoản<input autoComplete="username" value={credentials.username} onChange={e => setCredentials({ ...credentials, username: e.target.value })}/></label><label>Mật khẩu<input type="password" autoComplete="current-password" value={credentials.password} onChange={e => setCredentials({ ...credentials, password: e.target.value })}/></label><button className="btn primary">Đăng nhập</button></form></section></MainLayout>;
  return <MainLayout adminArea adminLogout={logoutAdmin} adminLoggingOut={loggingOut}><section className="container section admin"><div className="section-heading"><div><span className="eyebrow">PICKLEZONE MANAGER</span><h1>Quản lý cửa hàng & sân</h1></div></div>{message && <p className="inline-message">{message}</p>}
    <div className="stats"><div><b>{courts.length}</b><span>Sân</span></div><div><b>{bookings.length}</b><span>Phiếu</span></div><div><b>{orders.length}</b><span>Đơn</span></div><div><b>{products.length}</b><span>Sản phẩm</span></div></div>
    {notices.items.length>0 && <aside className="admin-notice-banner" aria-label="Thông báo yêu cầu mới"><Bell size={23}/><div><strong>Có yêu cầu chưa xem</strong><p>Khách hàng vừa đặt sân, đặt hàng hoặc đăng ký mượn phụ kiện. Chọn mục bên dưới để kiểm tra.</p><div className="admin-notice-links">{Object.entries(notices.counts).filter(([,count])=>count>0).map(([kind,count])=><button type="button" key={kind} onClick={()=>openNotices(kind)}>{noticeLabels[kind]} <b>{count}</b><span aria-hidden="true">→</span></button>)}</div></div></aside>}
    {notices.error && <p className="inline-message error" role="status">Chưa cập nhật được thông báo: {notices.error} <button type="button" className="btn text" onClick={notices.refresh}>Thử lại</button></p>}
    {notices.toast && <aside className="admin-notice-toast" role="status"><Bell size={21}/><div><strong>Có yêu cầu mới</strong><p>{Object.entries(noticeCounts(notices.toast.items)).filter(([,count])=>count>0).map(([kind,count])=>`${count} ${noticeLabels[kind].toLowerCase()}`).join(' · ')}</p><button type="button" onClick={()=>openNotices(notices.toast.items[0].kind)}>Xem ngay →</button></div><button type="button" className="admin-notice-dismiss" aria-label="Đóng thông báo" onClick={notices.dismissToast}><X size={17}/></button></aside>}
    <div className="tabs">{[['bookings','Phiếu sân'],['courts','Sân & giá'],['orders','Đơn hàng'],['products','Sản phẩm'],['analytics','Thống kê'],['loans','Phụ kiện khách hàng mượn'],['payments','Thanh toán'],['hero','Giải đấu'],['elo','Elo']].map(([key, label]) => <button key={key} className={`${tab === key ? 'active' : ''}${notices.counts[key]>0?' has-new-notices':''}`} onClick={() => selectTab(key)}>{label}{notices.counts[key]>0 && <span className="admin-new-badge" aria-label={`${notices.counts[key]} mới`}>{notices.counts[key]>99?'99+':notices.counts[key]}</span>}</button>)}</div>
    {tab === 'analytics' && <AdminAnalytics/>}
    {tab === 'elo' && <EloAdmin/>}
    {tab === 'bookings' && <BookingOperationsPanel bookings={bookings} onAction={runBookingAction} onCancel={(booking, reason) => runBookingAction(booking.id, 'cancel', { reason })} isAdmin/>}
    {tab === 'courts' && <CourtManagementPanel courts={courts} onChanged={refresh}/>}
    {tab === 'loans' && <LoanAccessoriesAdmin categories={categories} onChanged={refresh} receiptRequest={loanReceiptRequest} unreadCount={notices.counts.loans} onReceiptsViewed={()=>openNotices('loans')}/>}
    {tab === 'hero' && <TournamentAdmin onSessionExpired={() => { setAdmin(false); setMessage('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'); }}/>}
    {tab === 'orders' && <div className="table-card">
      <div className="admin-order-heading"><h2>Đơn hàng</h2>
        <label>Lọc trạng thái<select value={orderFilter} onChange={event => setOrderFilter(event.target.value)}>
          <option value="all">Tất cả ({orders.length})</option>
          <option value="active">Đang xử lý ({orders.filter(order => !['COMPLETED', 'CANCELLED', 'EXPIRED'].includes(order.status)).length})</option>
          <option value="completed">Hoàn tất ({orders.filter(order => order.status === 'COMPLETED').length})</option>
          <option value="cancelled">Đã hủy ({orders.filter(order => order.status === 'CANCELLED').length})</option>
        </select></label>
      </div>
      <div className="table-scroll"><table><thead><tr><th>Mã</th><th>Khách</th><th>Cách nhận</th><th>Tổng</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>{filteredOrders.map(item => {
      const busy = busyOrderId === item.id;
      const paidAmount = Number(item.paidAmount ?? payments.filter(payment => payment.orderCode === item.orderCode && payment.status === 'SUCCEEDED')
        .reduce((sum, payment) => sum + Number(payment.amount), 0));
      return <tr key={item.id}><td>{item.orderCode}</td><td>{item.guestName}</td><td>{fulfillmentLabel(item.fulfillmentMethod)}{item.courtName && ` · ${item.courtName}`}</td><td>{money(item.totalAmount)}</td><td><span className="badge">{item.status === 'NEW' ? paidAmount < Number(item.totalAmount) ? 'Chờ thanh toán QR' : 'Chờ xác nhận' : orderStatusLabel(item.status)}</span></td><td><div className="orders-actions">
        {item.status === 'NEW' && <button type="button" className="order-action order-action-primary" disabled={busy || paidAmount < Number(item.totalAmount)} title={paidAmount < Number(item.totalAmount) ? 'Chờ khách thanh toán QR đủ tiền' : undefined} onClick={() => runOrderAction(item.id, 'confirm')}>{busy ? 'Đang xử lý…' : 'Xác nhận'}</button>}
        {item.status === 'CONFIRMED' && item.fulfillmentMethod === 'HOME_DELIVERY' && <button type="button" className="order-action order-action-ship" disabled={busy || paidAmount < Number(item.totalAmount)} title={paidAmount < Number(item.totalAmount) ? 'Chờ khách thanh toán QR đủ tiền' : undefined} onClick={() => runOrderAction(item.id, 'ship')}>{busy ? 'Đang xử lý…' : 'Đang giao'}</button>}
        {item.status === 'CONFIRMED' && item.fulfillmentMethod === 'STORE_PICKUP' && <button type="button" className="order-action order-action-primary" disabled={busy} onClick={() => runOrderAction(item.id, 'ready-for-pickup')}>{busy ? 'Đang xử lý…' : 'Sẵn sàng nhận'}</button>}
        {item.status === 'CONFIRMED' && item.fulfillmentMethod === 'COURT_DELIVERY' && <button type="button" className="order-action order-action-primary" disabled={busy} onClick={() => runOrderAction(item.id, 'prepare')}>{busy ? 'Đang xử lý…' : 'Chuẩn bị'}</button>}
        {item.status === 'PREPARING' && item.fulfillmentMethod === 'HOME_DELIVERY' && <button type="button" className="order-action order-action-ship" disabled={busy || paidAmount < Number(item.totalAmount)} title={paidAmount < Number(item.totalAmount) ? 'Chờ khách thanh toán QR đủ tiền' : undefined} onClick={() => runOrderAction(item.id, 'ship')}>{busy ? 'Đang xử lý…' : 'Đang giao'}</button>}
        {item.status === 'PREPARING' && item.fulfillmentMethod === 'STORE_PICKUP' && <button type="button" className="order-action order-action-primary" disabled={busy} onClick={() => runOrderAction(item.id, 'ready-for-pickup')}>{busy ? 'Đang xử lý…' : 'Sẵn sàng nhận'}</button>}
        {item.status === 'RECEIVED' && <button type="button" className="order-action order-action-complete"
          disabled={busy}
          onClick={() => runOrderAction(item.id, 'complete')}>{busy ? 'Đang xử lý…' : 'Hoàn tất'}</button>}
        <OrderDeliveryActions order={item} busy={busyOrderId !== null} onAction={runOrderAction}/>
        {item.fulfillmentMethod === 'COURT_DELIVERY' && item.status !== 'COMPLETED' && item.status !== 'CANCELLED' && <button type="button" className="order-action order-action-primary" disabled={busy} onClick={() => { const username = prompt('Tài khoản nhân viên:'); if (username) runOrderAction(item.id, 'assign', { username }); }}>Giao nhân viên</button>}
        {['NEW', 'CONFIRMED', 'PREPARING', 'READY_FOR_PICKUP'].includes(item.status) && <button type="button" className="order-action order-action-cancel" disabled={busy} onClick={() => runOrderAction(item.id, 'cancel')}>Hủy đơn</button>}
      </div></td></tr>;
    })}{!filteredOrders.length && <tr><td colSpan={6}>Không có đơn hàng trong trạng thái đã chọn.</td></tr>}</tbody></table></div></div>}
    {tab === 'products' && <ProductManager products={products} categories={categories} onChanged={async () => setProducts(await api('/admin/products'))}/>}
    {tab === 'payments' && <div className="table-card"><h2>Giao dịch</h2><div className="table-scroll"><table><thead><tr><th>ID</th><th>Tạo lúc</th><th>Phiếu / đơn</th><th>Mục đích</th><th>Kênh</th><th>Số tiền</th><th>Trạng thái</th><th>Nhận tiền</th><th>Tham chiếu</th></tr></thead><tbody>{newestPayments.map(item => <tr key={item.paymentId}><td>#{item.paymentId}</td><td>{localTime(item.createdAt)}</td><td>{item.bookingCode || item.orderCode || '—'}</td><td>{paymentPurposeLabel(item.purpose)}</td><td>{paymentProviderLabel(item.provider)}</td><td>{money(item.amount)}</td><td><span className="badge">{paymentStatusLabel(item.status)}</span></td><td>{item.paidAt ? localTime(item.paidAt) : '—'}</td><td>{item.providerReference || '—'}</td></tr>)}</tbody></table></div></div>}
  </section></MainLayout>;
}
