import { lazy, Suspense, useEffect } from 'react';
import { ArrowDownRight, ArrowRight, CalendarDays, CalendarRange, Clock3, ShoppingBag, Ticket, UsersRound } from 'lucide-react';
import MainLayout from '../layouts/MainLayout';
import { prefetchApi } from '../shared/api/apiClient';
import { defaultBookingSelection } from '../features/bookings/defaultBookingSelection';
import { navigate, useRoute } from './router';
import { usePlayerAuth } from '../features/auth/PlayerAuthContext';
import ProductsPage from '../features/products/pages/ProductsPage';
import ProductDetailPage from '../features/products/pages/ProductDetailPage';
import CourtsPage from '../features/courts/pages/CourtsPage';
import CartPage from '../features/cart/pages/CartPage';
import CheckoutPage from '../features/orders/pages/CheckoutPage';
import OrderDetailPage from '../features/orders/pages/OrderDetailPage';
import OrderTrackingPage from '../features/orders/pages/OrderTrackingPage';
import BookingDetailPage from '../features/bookings/pages/BookingDetailPage';
import CustomerBookingsPage from '../features/bookings/pages/CustomerBookingsPage';
import CustomerBookingTicketPage from '../features/bookings/pages/CustomerBookingTicketPage';
import BookingPaymentPage from '../features/bookings/pages/BookingPaymentPage';
import BookingLookupPage from '../features/bookings/pages/BookingLookupPage';

import StaffPage from '../features/orders/pages/StaffPage';
import EloPage from '../features/elo/EloPage';
import PlayerAuthPage from '../features/auth/pages/PlayerAuthPage';
import PlayerProfilePage from '../features/auth/pages/PlayerProfilePage';
import TournamentPromotion from '../features/tournament/TournamentPromotion';
import './home.css';
import heroPhoto from '../assets/picklezone-rally.webp';

const AdminPage = lazy(() => import('../features/auth/pages/AdminPage'));

const homeLinks = [
  { href: '#/booking-lookup', title: 'Tra cứu phiếu', description: 'Mở phiếu bằng mã đặt sân', icon: Ticket },
  { href: '#/my-bookings', title: 'Lịch đặt của tôi', description: 'Xem lại các sân đã đặt', icon: CalendarRange },
  { href: '#/products', title: 'Cửa hàng', description: 'Vợt, phụ kiện và thức uống', icon: ShoppingBag },
];

function HomePage() {
  useEffect(() => {
    const defaultDate = defaultBookingSelection().date;
    prefetchApi('/courts', 60_000);
    prefetchApi(`/court-availability?date=${defaultDate}`, 20_000);
  }, []);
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
    <TournamentPromotion/>
    <ProductsPage featured/>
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
  if (route === '/admin') return <Suspense fallback={<MainLayout adminArea><p role='status'>Đang tải quản lý…</p></MainLayout>}><AdminPage/></Suspense>;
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
  else if (route === '/order-tracking') page = <OrderTrackingPage/>;
  else if (route.startsWith('/orders/')) page = <OrderDetailPage key={route} code={route.split('/')[2]}/>;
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
