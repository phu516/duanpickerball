import { useEffect, useState } from 'react';
import { api } from '../../../shared/api/apiClient';
import { money } from '../../../shared/utils/format';
import { CalendarDays, Clock3, ShoppingBag, ShoppingCart } from 'lucide-react';
import { ColumnChart, ProductChart } from './AnalyticsCharts';
import './AdminAnalytics.css';

const vnDate = date => {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
};
const shift = (date, days) => { const result = new Date(date); result.setUTCDate(result.getUTCDate() + days); return vnDate(result); };
const today = vnDate(new Date());
const weekdayNames = ['Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy', 'Chủ nhật'];

const dateLabel = date => new Date(`${date}T00:00:00Z`).toLocaleDateString('vi-VN', { timeZone: 'UTC' });
const shortDateLabel = date => dateLabel(date).split('/').slice(0, 2).join('/');
const hourLabel = hour => `${String(hour).padStart(2, '0')}:00–${String((hour + 1) % 24).padStart(2, '0')}:00`;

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
  const dayRows = dayView === 'dates' ? [...(data?.playDays || [])].sort((a, b) => a.date.localeCompare(b.date))
    : [...(data?.weekdays || [])].sort((a, b) => a.weekday - b.weekday);
  const hourRows = [...(data?.playHours || [])].sort((a, b) => a.hour - b.hour);
  const productValue = row => salesView === 'quantity' ? row.quantity : Number(row.revenue);
  const productDisplay = row => salesView === 'quantity' ? `${row.quantity} món` : money(row.revenue);
  const onlineRows = [...(data?.onlineProducts || [])].sort((a, b) => productValue(b) - productValue(a));
  const onsiteRows = [...(data?.onsiteProducts || [])].sort((a, b) => b.quantity - a.quantity);
  const leadDay = [...(data?.playDays || [])].sort((a, b) => b.bookings - a.bookings)[0];
  const leadHour = [...hourRows].sort((a, b) => b.bookings - a.bookings)[0];
  const leadWeekday = [...(data?.weekdays || [])].sort((a, b) => b.average - a.average)[0];
  const validRange = range.from && range.to && range.from <= range.to;

  return <section className="analytics-panel">
    <div className="analytics-heading"><div><span className="eyebrow">BÁO CÁO HOẠT ĐỘNG</span><h2>Phân tích sân & sản phẩm</h2><p>Theo dõi nhu cầu chơi và hiệu quả bán hàng trong kỳ.</p></div><span className="analytics-timezone"><Clock3 size={14}/> Giờ Việt Nam · GMT+7</span></div>
    <div className="analytics-filters" aria-label="Khoảng thời gian thống kê">
      <div className="analytics-presets"><button type="button" className={preset === '7' ? 'active' : ''} onClick={() => setDays(7)}>7 ngày</button><button type="button" className={preset === '30' ? 'active' : ''} onClick={() => setDays(30)}>30 ngày</button></div>
      <label>Từ ngày <input type="date" value={range.from} onChange={event => { setPreset('custom'); setRange(current => ({ ...current, from: event.target.value })); }}/></label>
      <label>Đến ngày <input type="date" value={range.to} onChange={event => { setPreset('custom'); setRange(current => ({ ...current, to: event.target.value })); }}/></label>
      {validRange && <span className="analytics-range-label"><CalendarDays size={15}/>{dateLabel(range.from)} — {dateLabel(range.to)}</span>}
    </div>
    {error && <p className="inline-message error" role="alert">{error}</p>}
    {loading && <div className="analytics-loading" role="status"><span/>Đang tải báo cáo…</div>}
    {!loading && !error && data && <>
      <div className="analytics-highlights" aria-label="Tóm tắt nổi bật">
        <div className="analytics-highlight"><span><CalendarDays size={16}/>Ngày cao điểm</span><strong>{leadDay?.bookings ? dateLabel(leadDay.date) : '—'}</strong><small>{leadDay?.bookings ? `${leadDay.bookings} lượt chơi` : 'Chưa có dữ liệu'}</small></div>
        <div className="analytics-highlight"><span><Clock3 size={16}/>Khung giờ cao điểm</span><strong>{leadHour?.bookings ? hourLabel(leadHour.hour) : '—'}</strong><small>{leadHour?.bookings ? `${leadHour.bookings} lượt chơi` : 'Chưa có dữ liệu'}</small></div>
        <div className="analytics-highlight"><span><ShoppingBag size={16}/>Sản phẩm online dẫn đầu</span><strong title={onlineRows[0]?.productName}>{onlineRows[0] ? onlineRows[0].productName : '—'}</strong><small>{onlineRows[0] ? productDisplay(onlineRows[0]) : 'Chưa có dữ liệu'}</small></div>
        <div className="analytics-highlight"><span><ShoppingCart size={16}/>Sản phẩm tại sân dẫn đầu</span><strong title={onsiteRows[0]?.productName}>{onsiteRows[0] ? onsiteRows[0].productName : '—'}</strong><small>{onsiteRows[0] ? `${onsiteRows[0].quantity} món` : 'Chưa có dữ liệu'}</small></div>
      </div>
      <div className="analytics-grid">
      <article className="analytics-card"><header><div><span className="eyebrow">NHU CẦU CHƠI</span><h3>{dayView === 'dates' ? 'Lượt chơi theo ngày' : 'Lượt chơi theo thứ'}</h3></div><div className="analytics-switch" role="group" aria-label="Xem lượt chơi"><button type="button" aria-pressed={dayView === 'dates'} className={dayView === 'dates' ? 'active' : ''} onClick={() => setDayView('dates')}>Theo ngày</button><button type="button" aria-pressed={dayView === 'weekdays'} className={dayView === 'weekdays' ? 'active' : ''} onClick={() => setDayView('weekdays')}>Thứ trong tuần</button></div></header><p className="analytics-card-note">{dayView === 'dates' ? 'Số lượt chơi theo trình tự thời gian.' : 'Số lượt trung bình mỗi ngày, phân theo thứ trong tuần.'}</p>
        <div className="analytics-insight">{dayView === 'dates' ? leadDay?.bookings > 0 ? <>Cao nhất: <strong>{dateLabel(leadDay.date)}</strong><span>· {leadDay.bookings} lượt</span></> : 'Chưa có ngày cao điểm' : leadWeekday?.average > 0 ? <>Cao nhất: <strong>{weekdayNames[leadWeekday.weekday - 1]}</strong><span>· {leadWeekday.average.toLocaleString('vi-VN', { maximumFractionDigits: 1 })} lượt/ngày</span></> : 'Chưa có dữ liệu theo thứ'}</div>
        <ColumnChart key={dayView} title={dayView === 'dates' ? 'Lượt chơi theo ngày' : 'Lượt chơi theo thứ'} rows={dayRows} value={row => dayView === 'dates' ? row.bookings : row.average} label={row => dayView === 'dates' ? dateLabel(row.date) : weekdayNames[row.weekday - 1]} shortLabel={row => dayView === 'dates' ? shortDateLabel(row.date) : row.weekday === 7 ? 'CN' : `T${row.weekday + 1}`} display={row => dayView === 'dates' ? `${row.bookings} lượt` : `${row.average.toLocaleString('vi-VN', { maximumFractionDigits: 2 })} lượt/ngày`} unit={dayView === 'dates' ? 'Lượt chơi' : 'Lượt/ngày'} fractional={dayView === 'weekdays'} empty="Không có lượt chơi trong khoảng thời gian đã chọn."/>
      </article>
      <article className="analytics-card"><header><div><span className="eyebrow">PHÂN BỐ TRONG NGÀY</span><h3>Lượt chơi theo giờ</h3></div></header><p className="analytics-card-note">Đếm các lượt có thời gian chơi trong từng khung giờ.</p>
        <div className="analytics-insight">{leadHour?.bookings > 0 ? <>Cao điểm: <strong>{hourLabel(leadHour.hour)}</strong><span>· {leadHour.bookings} lượt</span></> : 'Chưa có khung giờ cao điểm'}</div>
        <ColumnChart title="Lượt chơi theo giờ" rows={hourRows} value={row => row.bookings} label={row => hourLabel(row.hour)} shortLabel={row => `${String(row.hour).padStart(2, '0')}h`} display={row => `${row.bookings} lượt`} unit="Lượt chơi" empty="Không có lượt chơi trong khoảng thời gian đã chọn."/>
      </article>
      <article className="analytics-card"><header><div><span className="eyebrow">ĐƠN GIAO NHÀ ĐÃ HOÀN TẤT</span><h3>Sản phẩm bán online</h3></div><div className="analytics-switch" role="group" aria-label="Chỉ số sản phẩm online"><button type="button" aria-pressed={salesView === 'quantity'} className={salesView === 'quantity' ? 'active' : ''} onClick={() => setSalesView('quantity')}>Số lượng</button><button type="button" aria-pressed={salesView === 'revenue'} className={salesView === 'revenue' ? 'active' : ''} onClick={() => setSalesView('revenue')}>Doanh thu</button></div></header><p className="analytics-card-note">Xếp hạng sản phẩm từ đơn giao nhà đã hoàn tất.</p>
        <ProductChart rows={onlineRows} value={productValue} display={productDisplay} unit={salesView === 'quantity' ? 'Số lượng' : 'Doanh thu (₫)'} empty="Chưa có đơn giao nhà hoàn tất trong khoảng này."/>
      </article>
      <article className="analytics-card"><header><div><span className="eyebrow">PHIẾU ĐÃ TRẢ SÂN & MUA TRỰC TIẾP</span><h3>Sản phẩm mua tại sân</h3></div></header><p className="analytics-card-note">Từ phiếu đã trả sân hoặc giao dịch trực tiếp hoàn tất.</p>
        <ProductChart rows={onsiteRows} value={row => row.quantity} display={row => `${row.quantity} món`} unit="Số lượng" empty="Chưa có sản phẩm mua tại sân trong khoảng này."/>
      </article>
    </div></>}
  </section>;
}
