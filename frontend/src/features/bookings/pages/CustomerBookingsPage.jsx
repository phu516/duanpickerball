import { useState } from 'react';
import { CalendarDays, ArrowRight, Coffee, RefreshCw, Ticket } from 'lucide-react';
import { bookingStatusLabel } from '../bookingLifecycle';
import { customerBookingFilters, customerBookingStatus } from '../customerBookings';
import { useCustomerBooking } from '../useCustomerBooking';
import { guestBookingApi } from '../api/guestBookingApi';
import CourtAddonsModal from '../components/CourtAddonsModal';
import { localTime, money } from '../../../shared/utils/format';
import './CustomerBookingsPage.css';

export default function CustomerBookingsPage() {
  const [group, setGroup] = useState('all');
  const [page, setPage] = useState(0);
  const [addonBooking, setAddonBooking] = useState(null);
  const [addonBusy, setAddonBusy] = useState(false);
  const [addonError, setAddonError] = useState('');
  const [notice, setNotice] = useState('');
  const { data, loading, error, refresh } = useCustomerBooking(`/me/bookings?group=${group}&page=${page}`);

  async function saveAddons(items) {
    if (!items.length) { setAddonBooking(null); return; }
    setAddonBusy(true); setAddonError('');
    try {
      await guestBookingApi.addMyItems(addonBooking.bookingCode, items.map(i => ({ variantId: i.variantId || null, loanAccessoryId: i.loanAccessoryId || null, quantity: i.quantity, kind: i.kind })));
      setNotice(`Đã thêm ${items.reduce((s, i) => s + i.quantity, 0)} món vào phiếu ${addonBooking.bookingCode}.`);
      setAddonBooking(null);
      refresh();
    } catch (e) {
      setAddonError(e.message || 'Không thể thêm thức uống vào phiếu.');
    } finally {
      setAddonBusy(false);
    }
  }

  return <section className="container section customer-bookings-page">
    <div className="section-heading"><div><span className="eyebrow">LỊCH HẸN CỦA BẠN</span><h1>Lịch đặt sân của tôi</h1>
      <p>Tra cứu lịch sử, mở phiếu khi đến sân và gọi thêm thức uống khi đang chơi.</p></div>
      <a className="btn primary" href="#/courts"><CalendarDays size={19}/> Đặt sân mới</a></div>
    <div className="customer-booking-toolbar"><div className="customer-booking-filters" aria-label="Lọc phiếu đặt sân">
      {customerBookingFilters.map(([value, label]) => <button type="button" key={value} aria-pressed={group === value}
        onClick={() => { setGroup(value); setPage(0); }}>{label}</button>)}
    </div><button className="btn outline" type="button" disabled={loading} onClick={refresh}><RefreshCw size={17}/> Tải lại</button></div>
    {notice && <p className="inline-message" role="status">{notice}</p>}
    {error && <p role="alert" className="inline-message error">{error} <button type="button" onClick={refresh}>Thử lại</button></p>}
    {loading && <p role="status">Đang cập nhật lịch đặt sân…</p>}
    {data && !data.items.length && <div className="customer-booking-empty"><Ticket size={42}/><h2>Chưa có phiếu trong mục này</h2>
      <p>Các phiếu được đặt bằng tài khoản này sẽ xuất hiện tại đây.</p><a className="btn outline" href="#/courts">Xem sân và lịch trống</a></div>}
    {data?.items.length > 0 && <><p className="customer-booking-count">{data.totalElements} phiếu đặt sân</p>
      <div className="customer-booking-grid">{data.items.map(({ booking, status }) => {
        const liveStatus = customerBookingStatus({ ...booking, status });
        const canOrderAddons = ['HOLD', 'CONFIRMED', 'ARRIVED', 'CHECKED_IN'].includes(liveStatus) && Date.parse(booking.endAt) > Date.now();
        return <article className="customer-booking-card" key={booking.bookingCode}>
          <div className="customer-booking-card-top"><span><Ticket size={18}/> {booking.bookingCode}</span>
            <span className={`customer-booking-status ${status.toLowerCase()}`}>{bookingStatusLabel(liveStatus)}</span></div>
          <h2>{booking.courtName}</h2><p className="customer-booking-time"><CalendarDays size={20}/><span>{localTime(booking.startAt)}<br/>đến {localTime(booking.endAt)}</span></p>
          <dl>
            <div><dt>Tiền sân</dt><dd>{money(booking.courtAmount ?? booking.totalAmount)}</dd></div>
            {booking.items?.some(i => i.itemKind !== 'LOAN') && <div><dt>Thức uống ({booking.items.filter(i => i.itemKind !== 'LOAN').reduce((s, i) => s + i.quantity, 0)} món)</dt><dd>{money(booking.itemsAmount)}</dd></div>}
            {booking.items?.some(i => i.itemKind === 'LOAN') && <div><dt>Mượn vợt &amp; bóng</dt><dd>{booking.items.filter(i => i.itemKind === 'LOAN').reduce((s, i) => s + i.quantity, 0)} món · Miễn phí</dd></div>}
            <div><dt>Tổng bill</dt><dd><strong>{money(booking.totalAmount)}</strong></dd></div>
            <div><dt>Cọc yêu cầu</dt><dd>{money(booking.depositRequired)}</dd></div>
          </dl>
          <div className="customer-booking-card-actions">
            {canOrderAddons && <button type="button" className="btn primary" onClick={() => { setAddonError(''); setNotice(''); setAddonBooking(booking); }}><Coffee size={17}/> Gọi thức uống</button>}
            <a className="btn outline" href={`#/my-bookings/${encodeURIComponent(booking.bookingCode)}`}>Xem phiếu <ArrowRight size={17}/></a>
          </div>
        </article>;
      })}</div>
      <nav className="customer-booking-pagination" aria-label="Phân trang lịch đặt sân"><button type="button" className="btn outline" disabled={page === 0 || loading} onClick={() => setPage(value => value - 1)}>Trang trước</button>
        <span>Trang {data.page + 1} / {data.totalPages}</span><button type="button" className="btn outline" disabled={page + 1 >= data.totalPages || loading} onClick={() => setPage(value => value + 1)}>Trang sau</button></nav></>}
    <CourtAddonsModal isOpen={!!addonBooking} confirmLabel="Thêm vào phiếu sân" busy={addonBusy} error={addonError} onClose={() => { if (!addonBusy) setAddonBooking(null); }} onConfirm={saveAddons}/>
  </section>;
}
