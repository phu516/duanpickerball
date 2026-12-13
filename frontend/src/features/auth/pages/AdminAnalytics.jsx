import { useEffect, useState } from 'react';
import { api } from '../../../shared/api/apiClient';
import { money } from '../../../shared/utils/format';
import './AdminAnalytics.css';

const vnDate = date => {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
};
const shift = (date, days) => { const result = new Date(date); result.setUTCDate(result.getUTCDate() + days); return vnDate(result); };
const today = vnDate(new Date());
const weekdayNames = ['Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy', 'Chủ nhật'];

function BarRows({ rows, value, label, display, empty }) {
  const max = Math.max(1, ...rows.map(value));
  if (!rows.some(row => value(row) > 0)) return <p className="analytics-empty">{empty}</p>;
  return <div className="analytics-bars">{rows.map((row, index) => <div className="analytics-bar-row" key={index}>
    <span className="analytics-bar-label" title={label(row)}><small>{String(index + 1).padStart(2, '0')}</small>{label(row)}</span>
    <div className="analytics-bar-track"><div className="analytics-bar-fill" style={{ width: `${Math.max(3, value(row) / max * 100)}%` }}/></div>
    <strong>{display(row)}</strong>
  </div>)}</div>;
}

export default function AdminAnalytics() {
  const [range, setRange] = useState(() => ({ from: shift(new Date(), -29), to: today }));
  const [preset, setPreset] = useState('30');
  const [dayView, setDayView] = useState('dates');
  const [salesView, setSalesView] = useState('quantity');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!range.from || !range.to || range.from > range.to) { setError('Khoảng ngày không hợp lệ.'); setLoading(false); return; }
    let active = true;
    setLoading(true); setError('');
    api(`/admin/analytics?from=${range.from}&to=${range.to}`)
      .then(result => { if (active) setData(result); })
      .catch(failure => { if (active) { setError(failure.message); setData(null); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [range.from, range.to]);

  const setDays = days => { setPreset(String(days)); setRange({ from: shift(new Date(), 1 - days), to: today }); };
  const dayRows = dayView === 'dates' ? [...(data?.playDays || [])].sort((a, b) => b.bookings - a.bookings).slice(0, 14)
    : [...(data?.weekdays || [])].sort((a, b) => b.average - a.average);
  const hourRows = [...(data?.playHours || [])].sort((a, b) => b.bookings - a.bookings);
  const productValue = row => salesView === 'quantity' ? row.quantity : Number(row.revenue);
  const productDisplay = row => salesView === 'quantity' ? `${row.quantity} món` : money(row.revenue);
  const onlineRows = [...(data?.onlineProducts || [])].sort((a, b) => productValue(b) - productValue(a));
  const onsiteRows = [...(data?.onsiteProducts || [])].sort((a, b) => b.quantity - a.quantity);
  const leadDay = [...(data?.playDays || [])].sort((a, b) => b.bookings - a.bookings)[0];
  const leadHour = hourRows[0];

  return <section className="analytics-panel">
    <div className="analytics-heading"><div><span className="eyebrow">THỐNG KÊ HOẠT ĐỘNG</span><h2>Phân tích sân & sản phẩm</h2><p>Theo dõi thời điểm đông khách và những sản phẩm bán chạy trong khoảng đã chọn.</p></div><span className="analytics-timezone">Múi giờ Việt Nam</span></div>
    <div className="analytics-filters" aria-label="Khoảng thời gian thống kê">
      <div className="analytics-presets"><button type="button" className={preset === '7' ? 'active' : ''} onClick={() => setDays(7)}>7 ngày</button><button type="button" className={preset === '30' ? 'active' : ''} onClick={() => setDays(30)}>30 ngày</button></div>
      <label>Từ ngày <input type="date" value={range.from} onChange={event => { setPreset('custom'); setRange(current => ({ ...current, from: event.target.value })); }}/></label>
      <label>Đến ngày <input type="date" value={range.to} onChange={event => { setPreset('custom'); setRange(current => ({ ...current, to: event.target.value })); }}/></label>
    </div>
    {error && <p className="inline-message error" role="alert">{error}</p>}
    {loading && <p className="analytics-loading">Đang tải số liệu…</p>}
    {!loading && data && <>
      <div className="analytics-highlights" aria-label="Tóm tắt nổi bật">
        <div className="analytics-highlight"><span>Ngày đông khách nhất</span><strong>{leadDay?.bookings ? new Date(`${leadDay.date}T00:00:00Z`).toLocaleDateString('vi-VN', { timeZone: 'UTC' }) : '—'}</strong><small>{leadDay?.bookings ? `${leadDay.bookings} lượt chơi` : 'Chưa có dữ liệu'}</small></div>
        <div className="analytics-highlight"><span>Giờ đông khách nhất</span><strong>{leadHour?.bookings ? `${String(leadHour.hour).padStart(2, '0')}:00` : '—'}</strong><small>{leadHour?.bookings ? `${leadHour.bookings} lượt chơi` : 'Chưa có dữ liệu'}</small></div>
        <div className="analytics-highlight"><span>Bán online nổi bật</span><strong title={onlineRows[0]?.productName}>{onlineRows[0] ? onlineRows[0].productName : '—'}</strong><small>{onlineRows[0] ? productDisplay(onlineRows[0]) : 'Chưa có dữ liệu'}</small></div>
        <div className="analytics-highlight"><span>Mua tại sân nổi bật</span><strong title={onsiteRows[0]?.productName}>{onsiteRows[0] ? onsiteRows[0].productName : '—'}</strong><small>{onsiteRows[0] ? `${onsiteRows[0].quantity} món` : 'Chưa có dữ liệu'}</small></div>
      </div>
      <div className="analytics-grid">
      <article className="analytics-card"><header><div><span className="eyebrow">LƯỢT CHƠI</span><h3>Ngày chơi đông nhất</h3></div><div className="analytics-switch"><button type="button" className={dayView === 'dates' ? 'active' : ''} onClick={() => setDayView('dates')}>Theo ngày</button><button type="button" className={dayView === 'weekdays' ? 'active' : ''} onClick={() => setDayView('weekdays')}>Thứ trong tuần</button></div></header><p className="analytics-card-note">{dayView === 'dates' ? 'Số lượt theo từng ngày chơi.' : 'Số lượt trung bình theo thứ trong tuần.'}</p>
        <BarRows rows={dayRows} value={row => dayView === 'dates' ? row.bookings : row.average} label={row => dayView === 'dates' ? new Date(`${row.date}T00:00:00Z`).toLocaleDateString('vi-VN', { timeZone: 'UTC' }) : weekdayNames[row.weekday - 1]} display={row => dayView === 'dates' ? `${row.bookings} lượt` : `${row.average.toFixed(1)} lượt/ngày`} empty="Chưa có lượt khách đến sân trong khoảng này."/>
      </article>
      <article className="analytics-card"><header><div><span className="eyebrow">LƯỢT CHƠI</span><h3>Giờ chơi đông nhất</h3></div></header><p className="analytics-card-note">Số lượt theo giờ bắt đầu chơi.</p>
        <BarRows rows={hourRows} value={row => row.bookings} label={row => `${String(row.hour).padStart(2, '0')}:00–${String((row.hour + 1) % 24).padStart(2, '0')}:00`} display={row => `${row.bookings} lượt`} empty="Chưa có lượt khách đến sân trong khoảng này."/>
      </article>
      <article className="analytics-card"><header><div><span className="eyebrow">ĐƠN GIAO NHÀ ĐÃ HOÀN TẤT</span><h3>Sản phẩm bán online</h3></div><div className="analytics-switch"><button type="button" className={salesView === 'quantity' ? 'active' : ''} onClick={() => setSalesView('quantity')}>Số lượng</button><button type="button" className={salesView === 'revenue' ? 'active' : ''} onClick={() => setSalesView('revenue')}>Doanh thu</button></div></header><p className="analytics-card-note">Ghi nhận khi đơn giao nhà được hoàn tất.</p>
        <BarRows rows={onlineRows} value={productValue} label={row => row.productName} display={productDisplay} empty="Chưa có đơn giao nhà hoàn tất trong khoảng này."/>
      </article>
      <article className="analytics-card"><header><div><span className="eyebrow">PHIẾU ĐÃ TRẢ SÂN & MUA TRỰC TIẾP</span><h3>Sản phẩm mua tại sân</h3></div></header><p className="analytics-card-note">Ghi nhận khi phiếu được trả sân hoặc giao dịch trực tiếp hoàn tất.</p>
        <BarRows rows={onsiteRows} value={row => row.quantity} label={row => row.productName} display={row => `${row.quantity} món`} empty="Chưa có đồ trên phiếu đã trả sân hoặc đơn mua trực tiếp trong khoảng này."/>
      </article>
    </div></>}
  </section>;
}
