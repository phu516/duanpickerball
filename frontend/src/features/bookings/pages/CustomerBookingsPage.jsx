import { useState } from 'react';
import { CalendarDays, ArrowRight, RefreshCw, Ticket } from 'lucide-react';
import { bookingStatusLabel } from '../bookingLifecycle';
import { customerBookingFilters, customerBookingStatus } from '../customerBookings';
import { useCustomerBooking } from '../useCustomerBooking';
import { localTime, money } from '../../../shared/utils/format';
import './CustomerBookingsPage.css';

export default function CustomerBookingsPage() {
  const [group, setGroup] = useState('all');
  const [page, setPage] = useState(0);
  const { data, loading, error, refresh } = useCustomerBooking(`/me/bookings?group=${group}&page=${page}`);
  return <section className="container section customer-bookings-page">
    <div className="section-heading"><div><span className="eyebrow">LỊCH HẸN CỦA BẠN</span><h1>Lịch đặt sân của tôi</h1>
      <p>Tra cứu lịch sử và mở phiếu để xuất trình khi đến sân.</p></div>
      <a className="btn primary" href="#/courts"><CalendarDays size={19}/> Đặt sân mới</a></div>
    <div className="customer-booking-toolbar"><div className="customer-booking-filters" aria-label="Lọc phiếu đặt sân">
      {customerBookingFilters.map(([value, label]) => <button type="button" key={value} aria-pressed={group === value}
        onClick={() => { setGroup(value); setPage(0); }}>{label}</button>)}
    </div><button className="btn outline" type="button" disabled={loading} onClick={refresh}><RefreshCw size={17}/> Tải lại</button></div>
    {error && <p role="alert" className="inline-message error">{error} <button type="button" onClick={refresh}>Thử lại</button></p>}
    {loading && <p role="status">Đang cập nhật lịch đặt sân…</p>}
    {data && !data.items.length && <div className="customer-booking-empty"><Ticket size={42}/><h2>Chưa có phiếu trong mục này</h2>
      <p>Các phiếu được đặt bằng tài khoản này sẽ xuất hiện tại đây.</p><a className="btn outline" href="#/courts">Xem sân và lịch trống</a></div>}
    {data?.items.length > 0 && <><p className="customer-booking-count">{data.totalElements} phiếu đặt sân</p>
      <div className="customer-booking-grid">{data.items.map(({ booking, status }) => <article className="customer-booking-card" key={booking.bookingCode}>
        <div className="customer-booking-card-top"><span><Ticket size={18}/> {booking.bookingCode}</span>
          <span className={`customer-booking-status ${status.toLowerCase()}`}>{bookingStatusLabel(customerBookingStatus({ ...booking, status }))}</span></div>
        <h2>{booking.courtName}</h2><p className="customer-booking-time"><CalendarDays size={20}/><span>{localTime(booking.startAt)}<br/>đến {localTime(booking.endAt)}</span></p>
        <dl><div><dt>Tiền sân</dt><dd>{money(booking.totalAmount)}</dd></div><div><dt>Cọc yêu cầu</dt><dd>{money(booking.depositRequired)}</dd></div></dl>
        <a className="btn outline" href={`#/my-bookings/${encodeURIComponent(booking.bookingCode)}`}>Xem phiếu đặt sân <ArrowRight size={18}/></a>
      </article>)}</div>
      <nav className="customer-booking-pagination" aria-label="Phân trang lịch đặt sân"><button type="button" className="btn outline" disabled={page === 0 || loading} onClick={() => setPage(value => value - 1)}>Trang trước</button>
        <span>Trang {data.page + 1} / {data.totalPages}</span><button type="button" className="btn outline" disabled={page + 1 >= data.totalPages || loading} onClick={() => setPage(value => value + 1)}>Trang sau</button></nav></>}
  </section>;
}
