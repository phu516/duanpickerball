import { lazy, Suspense, useEffect, useState } from 'react';
import { ArrowDownRight, ArrowRight, CalendarDays, CalendarRange, Clock3, ShoppingBag, Ticket, UsersRound } from 'lucide-react';
import MainLayout from '../layouts/MainLayout';
import { api, apiUrl, cachedApi, getCached, prefetchApi } from '../shared/api/apiClient';
import { defaultBookingSelection } from '../features/bookings/defaultBookingSelection';
import { navigate, useRoute } from './router';
import { usePlayerAuth } from '../features/auth/PlayerAuthContext';
import ProductsPage from '../features/products/pages/ProductsPage';
import ProductDetailPage from '../features/products/pages/ProductDetailPage';
import CourtsPage from '../features/courts/pages/CourtsPage';
import CartPage from '../features/cart/pages/CartPage';
import CheckoutPage from '../features/orders/pages/CheckoutPage';
import OrderDetailPage from '../features/orders/pages/OrderDetailPage';
import BookingDetailPage from '../features/bookings/pages/BookingDetailPage';
import CustomerBookingsPage from '../features/bookings/pages/CustomerBookingsPage';
import CustomerBookingTicketPage from '../features/bookings/pages/CustomerBookingTicketPage';
import BookingPaymentPage from '../features/bookings/pages/BookingPaymentPage';
import BookingLookupPage from '../features/bookings/pages/BookingLookupPage';

import StaffPage from '../features/orders/pages/StaffPage';
import EloPage from '../features/elo/EloPage';
import PlayerAuthPage from '../features/auth/pages/PlayerAuthPage';
import PlayerProfilePage from '../features/auth/pages/PlayerProfilePage';
import './hero-banner.css';
import './home.css';
import heroPhoto from '../assets/picklezone-rally.webp';

const AdminPage = lazy(() => import('../features/auth/pages/AdminPage'));

const homeLinks = [
  { href: '#/booking-lookup', title: 'Tra cứu phiếu', description: 'Mở phiếu bằng mã đặt sân', icon: Ticket },
  { href: '#/my-bookings', title: 'Lịch đặt của tôi', description: 'Xem lại các sân đã đặt', icon: CalendarRange },
  { href: '#/products', title: 'Cửa hàng', description: 'Vợt, phụ kiện và thức uống', icon: ShoppingBag },
];

function HomePage() {
  const [banner, setBanner] = useState(() => getCached('/hero/banner') ?? null);
  const [registrationOpen, setRegistrationOpen] = useState(() => getCached('/tournament/registration-status')?.open ?? false);
  const [registrationDialogOpen, setRegistrationDialogOpen] = useState(false);
  useEffect(() => {
    let active = true;
    const loadBanner = (force = false) => cachedApi('/hero/banner', {
      ttlMs: 60_000, force,
      onUpdate: data => { if (active) setBanner(data); },
    }).then(data => { if (active) setBanner(data); })
      .catch(() => { if (active) setBanner(null); });
    const loadRegistrationStatus = (force = false) => cachedApi('/tournament/registration-status', {
      ttlMs: 60_000, force,
      onUpdate: data => { if (active) setRegistrationOpen(data.open); },
    }).then(data => { if (active) setRegistrationOpen(data.open); })
      .catch(() => { if (active) setRegistrationOpen(false); });
    const refreshVisibleBanner = () => {
      if (document.visibilityState === 'visible') { loadBanner(true); loadRegistrationStatus(true); }
    };
    loadBanner(); loadRegistrationStatus();
    const defaultDate = defaultBookingSelection().date;
    prefetchApi('/courts', 60_000);
    prefetchApi(`/court-availability?date=${defaultDate}`, 20_000);
    prefetchApi('/tournament/schedule', 60_000);
    const timer = window.setInterval(refreshVisibleBanner, 60_000);
    window.addEventListener('focus', refreshVisibleBanner);
    document.addEventListener('visibilitychange', refreshVisibleBanner);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('focus', refreshVisibleBanner);
      document.removeEventListener('visibilitychange', refreshVisibleBanner);
    };
  }, []);
  const eventDateTime = banner && `${banner.eventStartAt}+07:00`;
  const eventDate = banner && new Date(eventDateTime).toLocaleDateString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit', month: '2-digit', year: 'numeric',
  });
  const eventTime = banner && new Date(eventDateTime).toLocaleTimeString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit',
  });
  return <div className="home-page">
    <section className="container home-hero" aria-labelledby="home-title">
      <div className="home-hero-copy">
        <span className="home-hero-label">Pickleball cùng PickleZone</span>
        <h1 id="home-title">Hẹn nhau<br/><span>trên sân.</span></h1>
        <p>Chọn khung giờ, đặt sân cùng bạn bè hoặc tìm trận đơn và đôi theo điểm Elo.</p>
        <div className="home-hero-actions">
          <a className="home-action home-action-primary" href="#/courts"><CalendarDays size={19} aria-hidden="true"/> Đặt sân <ArrowRight size={18} aria-hidden="true"/></a>
          <a className="home-action home-action-secondary" href="#/elo"><UsersRound size={19} aria-hidden="true"/> Tìm trận</a>
        </div>
        <div className="home-hero-hours"><Clock3 size={16} aria-hidden="true"/> Mở cửa mỗi ngày · 06:00–23:00</div>
      </div>
      <div className="home-hero-photo">
        <img src={heroPhoto} alt="Hai vận động viên phối hợp đón bóng trên sân pickleball" fetchPriority="high"/>
      </div>
    </section>
    <nav className="container home-quick-links" aria-label="Liên kết nhanh">
      {homeLinks.map(({ href, title, description, icon: Icon }) => (
        <a className="home-shortcut" key={href} href={href}>
          <span className="home-shortcut-icon"><Icon size={23} aria-hidden="true"/></span>
          <span><strong>{title}</strong><small>{description}</small></span>
          <ArrowDownRight className="home-shortcut-arrow" size={19} aria-hidden="true"/>
        </a>
      ))}
    </nav>
    {banner && <article className="container hero-event" aria-labelledby="home-event-title">
      <div className="hero-event-info">
        <span className={registrationOpen ? 'hero-event-label is-open' : 'hero-event-label'}>
          {registrationOpen ? 'Đang mở đăng ký' : 'Giải đấu PickleZone'}
        </span>
        <h2 id="home-event-title">{banner.title}</h2>
        <time dateTime={eventDateTime}>
          <CalendarDays size={18} aria-hidden="true"/> {eventDate} <span aria-hidden="true">·</span> {eventTime}
        </time>
        {banner.summary && <p>{banner.summary}</p>}
        {(registrationOpen || banner.linkUrl) && <div className="hero-event-actions">
          {registrationOpen && <button type="button" className="btn primary" onClick={() => setRegistrationDialogOpen(true)}>Đăng ký tham gia <ArrowRight size={17} aria-hidden="true"/></button>}
          {banner.linkUrl && <a className="text-link" href={banner.linkUrl} target="_blank" rel="noopener noreferrer">Xem chi tiết <ArrowRight size={17} aria-hidden="true"/></a>}
        </div>}
      </div>
      <div className="hero-event-image">
        <img src={apiUrl(`/hero/banner/image?v=${encodeURIComponent(banner.updatedAt)}`)} alt={`Poster giải đấu ${banner.title}`} loading="lazy"/>
      </div>
    </article>}
    <ProductsPage featured/>
    {registrationDialogOpen && <RegistrationDialog onClose={() => setRegistrationDialogOpen(false)}/>}
  </div>;
}

const tournamentCategories = ['Đơn nam', 'Đơn nữ', 'Đôi nam', 'Đôi nữ', 'Đôi nam nữ'];

function RegistrationDialog({ onClose }) {
  const [form, setForm] = useState({ fullName: '', phone: '', email: '', category: '', note: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [complete, setComplete] = useState(false);
  async function submit(event) {
    event.preventDefault(); setSaving(true); setError('');
    try {
      await api('/tournament/registrations', { method: 'POST', body: form });
      setComplete(true);
    } catch (err) { setError(err.message); }
    finally { setSaving(false); }
  }
  return <div className="tournament-registration-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !saving) onClose(); }}>
    <section className="tournament-registration-dialog" role="dialog" aria-modal="true" aria-labelledby="tournament-registration-title">
      <div className="tournament-registration-heading"><div><span className="eyebrow">PICKLEZONE TOURNAMENT</span><h2 id="tournament-registration-title">Đăng ký tham gia</h2></div><button type="button" aria-label="Đóng biểu mẫu" onClick={onClose} disabled={saving}>×</button></div>
      {complete ? <><p className="inline-message" role="status">Đăng ký thành công. Hẹn gặp bạn tại giải đấu!</p><button className="btn primary" type="button" onClick={onClose}>Hoàn tất</button></> : <form className="tournament-registration-form" onSubmit={submit}>
        <label>Họ và tên<input required maxLength="120" value={form.fullName} onChange={event => setForm(current => ({ ...current, fullName: event.target.value }))}/></label>
        <label>Số điện thoại<input required type="tel" maxLength="16" value={form.phone} onChange={event => setForm(current => ({ ...current, phone: event.target.value }))}/></label>
        <label>Email (không bắt buộc)<input type="email" maxLength="254" value={form.email} onChange={event => setForm(current => ({ ...current, email: event.target.value }))}/></label>
        <label>Hạng mục tham gia<select required value={form.category} onChange={event => setForm(current => ({ ...current, category: event.target.value }))}>
          <option value="" disabled hidden>Chọn hạng mục tham gia</option>
          {tournamentCategories.map(category => <option key={category} value={category}>{category}</option>)}
        </select></label>
        <label>Ghi chú<textarea rows="3" maxLength="500" value={form.note} onChange={event => setForm(current => ({ ...current, note: event.target.value }))}/></label>
        {error && <p className="inline-message error" role="alert">{error}</p>}
        <button className="btn primary" disabled={saving}>{saving ? 'Đang gửi…' : 'Gửi đăng ký'}</button>
      </form>}
    </section>
  </div>;
}

export default function App() {
  const routeWithQuery = useRoute();
  const route = routeWithQuery.split('?')[0];
  const { user } = usePlayerAuth();
  const requiresPlayer = route === '/courts' || route.startsWith('/booking-payments/')
    || route.startsWith('/bookings/') || route === '/profile' || route === '/elo'
    || route === '/cart' || route === '/checkout' || route === '/my-bookings' || route.startsWith('/my-bookings/');
  useEffect(() => {
    if (requiresPlayer && user === null) {
      navigate(`/login?next=${encodeURIComponent(routeWithQuery)}`);
    }
  }, [requiresPlayer, user, routeWithQuery]);
  if (requiresPlayer && !user) {
    return <MainLayout><section className="container section" role="status">{user === undefined ? 'Đang kiểm tra đăng nhập…' : 'Vui lòng đăng nhập để tiếp tục.'}</section></MainLayout>;
  }
  let page;
  if (route === '/') page = <HomePage/>;
  else if (route === '/products') page = <ProductsPage/>;
  else if (route.startsWith('/products/')) page = <ProductDetailPage id={route.split('/')[2]}/>;
  else if (route === '/courts') page = <CourtsPage/>;
  else if (route === '/cart') page = <CartPage/>;
  else if (route === '/checkout') page = <CheckoutPage/>;
  else if (route === '/booking-lookup') page = <BookingLookupPage/>;
  else if (route === '/my-bookings') page = <CustomerBookingsPage key={user?.username}/>;
  else if (route.startsWith('/my-bookings/')) page = <CustomerBookingTicketPage key={user?.username} code={route.split('/')[2]}/>;
  else if (route.startsWith('/booking-payments/')) page = <BookingPaymentPage code={route.split('/')[2]}/>;
  else if (route.startsWith('/bookings/')) page = <BookingDetailPage code={route.split('/')[2]}/>;
  else if (route.startsWith('/orders/')) page = <OrderDetailPage code={route.split('/')[2]}/>;
  else if (route === '/admin') page = <Suspense fallback={<p role="status">Đang tải quản lý…</p>}><AdminPage/></Suspense>;
  else if (route === '/elo') page = <EloPage/>;
  else if (route === '/profile') page = <PlayerProfilePage/>;
  else if (route === '/login') page = <PlayerAuthPage key={routeWithQuery} mode="login"/>;
  else if (route === '/register') page = <PlayerAuthPage key={routeWithQuery} mode="register"/>;
  else if (route === '/forgot-password') page = <PlayerAuthPage key={routeWithQuery} mode="forgot"/>;
  else if (route === '/reset-password') page = <PlayerAuthPage key={routeWithQuery} mode="forgot"/>;
  else if (route === '/verify-email') page = <PlayerAuthPage key={routeWithQuery} mode="verify"/>;
  else if (route === '/staff') page = <StaffPage/>;
  else page = <section className="container section"><h1>Không tìm thấy trang</h1><a href="#/">Về trang chủ</a></section>;
  return <MainLayout>{page}</MainLayout>;
}
