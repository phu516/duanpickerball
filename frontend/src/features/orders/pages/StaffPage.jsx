import { orderStatusLabel } from '../../../shared/utils/labels';
import { useEffect, useRef, useState } from 'react';
import { api, resetCsrf } from '../../../shared/api/apiClient';
import { money } from '../../../shared/utils/format';
import BookingOperationsPanel from '../../bookings/BookingOperationsPanel';
import { createBookingSync } from '../../bookings/bookingSync';

export default function StaffPage() {
  const [loggedIn, setLoggedIn] = useState(false);
  const [credentials, setCredentials] = useState({ username: '', password: '' });
  const [orders, setOrders] = useState([]);
  const [message, setMessage] = useState('');
  const [bookings, setBookings] = useState([]);
  const bookingSync = useRef(createBookingSync()).current;
  useEffect(() => {
    if (!loggedIn) return undefined;
    let active = true;
    let running = false;
    const loadBookings = async () => {
      if (running) return;
      running = true;
      try { await bookingSync.load(() => api('/staff/bookings'), items => { if (active) setBookings(items); }); }
      catch (error) { if (active) setMessage(error.message); }
      finally { running = false; }
    };
    loadBookings();
    const timer = setInterval(loadBookings, 5000);
    window.addEventListener('focus', loadBookings);
    return () => { active = false; clearInterval(timer); window.removeEventListener('focus', loadBookings); };
  }, [loggedIn]);
  async function bookingAction(id, name, body) {
    const path = { checkIn: 'check-in', complete: 'complete', reschedule: 'reschedule' }[name];
    let saved;
    await bookingSync.update(id, () => api(`/staff/bookings/${id}/${path}`, { method: 'POST', body }), updated => {
      saved = updated;
      setBookings(current => current.map(item => item.id === updated.id ? updated : item));
    });
    return saved;
  }
  useEffect(() => { load(); }, []);
  async function load() {
    try { setOrders(await api('/staff/fulfillments')); setLoggedIn(true); }
    catch { setLoggedIn(false); }
  }
  async function login(event) {
    event.preventDefault();
    try { await api('/admin/auth/login', { method: 'POST', body: new URLSearchParams(credentials), form: true }); resetCsrf('admin'); load(); }
    catch (error) { setMessage(error.message); }
  }
  async function action(id, name) {
    try { await api(`/staff/orders/${id}/${name}`, { method: 'POST' }); setMessage('Đã cập nhật đơn giao sân.'); load(); }
    catch (error) { setMessage(error.message); }
  }
  if (!loggedIn) return <section className="container section narrow"><span className="eyebrow">NHÂN VIÊN</span><h1>Đăng nhập giao đến sân</h1>{message && <p className="inline-message error">{message}</p>}<form className="detail-card form-stack" onSubmit={login}><label>Tài khoản<input value={credentials.username} onChange={e => setCredentials({ ...credentials, username: e.target.value })}/></label><label>Mật khẩu<input type="password" value={credentials.password} onChange={e => setCredentials({ ...credentials, password: e.target.value })}/></label><button className="btn primary">Đăng nhập</button></form></section>;
  return <section className="container section"><span className="eyebrow">NHÂN VIÊN</span><h1>Tiếp nhận khách & giao đến sân</h1><BookingOperationsPanel bookings={bookings} onAction={bookingAction}/><h2>Đơn giao đến sân được phân công</h2>{message && <p className="inline-message">{message}</p>}<div className="product-grid">{orders.map(order => <div key={order.id} className="detail-card"><h2>{order.orderCode}</h2><p>{order.courtName} · {order.guestName}</p>{order.deliveryAddress && <p><b>Ghi chú giao hàng:</b> {order.deliveryAddress}</p>}<p>{order.items.map(item => `${item.productName} × ${item.quantity}`).join(', ')}</p><strong>{money(order.totalAmount)}</strong><p><span className="badge">{orderStatusLabel(order.status)}</span></p>{order.status === 'CONFIRMED' && <button className="btn primary" onClick={() => action(order.id, 'start-preparation')}>Bắt đầu chuẩn bị</button>}{order.status === 'PREPARING' && <button className="btn primary" onClick={() => action(order.id, 'dispatch-to-court')}>Mang ra sân</button>}{order.status === 'OUT_FOR_COURT_DELIVERY' && <button className="btn primary" onClick={() => action(order.id, 'mark-delivered')}>Đã giao khách</button>}</div>)}</div>{!orders.length && <div className="empty-card">Chưa có đơn nào được giao cho bạn.</div>}</section>;
}
