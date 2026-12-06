import { bookingStatusLabel } from '../../bookings/bookingLifecycle';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, X } from 'lucide-react';
import { api, cachedApi, getCached, prefetchApi } from '../../../shared/api/apiClient';
import { localDate, localDateTime, localTime, money } from '../../../shared/utils/format';
import './CourtManagementPanel.css';

const weekdayNames = ['', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy', 'Chủ nhật'];
const mapTimes = ['06:00', '08:00', '10:00', '12:00', '14:00', '16:00', '17:00', '18:00', '19:00', '20:00', '21:00', '23:00'];
const slotTimes = Array.from({ length: 35 }, (_, idx) => {
  const totalMinutes = 6 * 60 + idx * 30;
  return `${String(Math.floor(totalMinutes / 60)).padStart(2, '0')}:${String(totalMinutes % 60).padStart(2, '0')}`;
});
const emptyCourtDraft = { code: '', name: '', surface: 'Acrylic', indoor: false, description: '' };
const tomorrow = () => localDate(Date.now() + 86_400_000);
const currentVietnamTime = () => new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Ho_Chi_Minh',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
}).format(new Date());

export default function CourtManagementPanel({ courts, onChanged }) {
  const [selectedCourt, setSelectedCourt] = useState(null);
  const [bookings, setBookings] = useState(() => getCached('/admin/bookings') ?? []);
  const [allPriceRules, setAllPriceRules] = useState(() => getCached('/admin/courts/price-rules') ?? []);
  const [availability, setAvailability] = useState(() => getCached(`/court-availability?date=${localDate(Date.now() + 86_400_000)}`) ?? []);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [mapDate, setMapDate] = useState(() => localDate(Date.now() + 86_400_000));
  const [mapFrom, setMapFrom] = useState('17:00');
  const [mapTo, setMapTo] = useState('19:00');
  const [bookingFilter, setBookingFilter] = useState('upcoming');
  const [courtDraft, setCourtDraft] = useState(emptyCourtDraft);
  const [newCourtPrice, setNewCourtPrice] = useState(120000);
  const [priceEdit, setPriceEdit] = useState(null);
  const [savingPrice, setSavingPrice] = useState(false);
  const savingPriceRef = useRef(false);
  const [nowTime, setNowTime] = useState(currentVietnamTime);
  const [lockConfirmationOpen, setLockConfirmationOpen] = useState(false);
  const courtDialogRef = useRef(null);
  const lockConfirmationRef = useRef(null);

  useEffect(() => {
    if (!selectedCourt) return undefined;
    setNowTime(currentVietnamTime());
    const timer = window.setInterval(() => setNowTime(currentVietnamTime()), 30_000);
    return () => window.clearInterval(timer);
  }, [selectedCourt]);

  useEffect(() => {
    if (message !== 'Đã cập nhật.') return undefined;
    const timer = window.setTimeout(() => setMessage(''), 3000);
    return () => window.clearTimeout(timer);
  }, [message]);

  // Prefetch bookings and all court price rules on mount so opening any court is instant
  useEffect(() => {
    prefetchApi('/admin/bookings', 15_000);
    prefetchApi('/admin/courts/price-rules', 30_000);
  }, []);

  useEffect(() => {
    let active = true;
    const path = `/court-availability?date=${mapDate}`;
    const cached = getCached(path);
    if (cached) setAvailability(cached);
    cachedApi(path, { ttlMs: 30_000, force: !cached, onUpdate(fresh) { if (active) setAvailability(fresh); } })
      .then(result => { if (active) setAvailability(result); })
      .catch(error => { if (active) setMessage(error.message); });
    return () => { active = false; };
  }, [mapDate]);

  useEffect(() => {
    if (!selectedCourt) return undefined;
    const previouslyFocused = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    courtDialogRef.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      previouslyFocused?.focus?.();
    };
  }, [selectedCourt?.id]);

  useEffect(() => {
    if (!selectedCourt) return undefined;
    function closeOnEscape(event) {
      if (event.key === 'Escape') {
        if (savingPriceRef.current) return;
        if (priceEdit) setPriceEdit(null);
        else if (lockConfirmationOpen) setLockConfirmationOpen(false);
        else setSelectedCourt(null);
      }
    }
    window.addEventListener('keydown', closeOnEscape);
    return () => {
      window.removeEventListener('keydown', closeOnEscape);
    };
  }, [selectedCourt, lockConfirmationOpen, priceEdit]);

  useEffect(() => {
    if (lockConfirmationOpen) lockConfirmationRef.current?.focus();
  }, [lockConfirmationOpen]);

  const priceRules = useMemo(() => (
    selectedCourt ? allPriceRules.filter(rule => rule.courtId === selectedCourt.id) : []
  ), [allPriceRules, selectedCourt]);

  const selectedBookings = useMemo(() => {
    if (!selectedCourt) return [];
    const result = bookings.filter(item => item.courtId === selectedCourt.id);
    if (bookingFilter === 'all') return result;
    const now = Date.now();
    return result.filter(item => new Date(item.endAt).getTime() >= now
      && ['HOLD', 'CONFIRMED', 'ARRIVED', 'CHECKED_IN'].includes(item.status));
  }, [bookings, bookingFilter, selectedCourt]);
  const activeCourtBookings = selectedCourt ? bookings.filter(item => item.courtId === selectedCourt.id
    && new Date(item.endAt).getTime() >= Date.now()
    && (['CONFIRMED', 'ARRIVED', 'CHECKED_IN'].includes(item.status)
      || (item.status === 'HOLD' && new Date(item.holdExpiresAt).getTime() >= Date.now()))) : [];

  const mapEndTimes = mapTimes.filter(time => time > mapFrom);

  function changeMapStart(time) {
    setMapFrom(time);
    if (mapTo <= time) setMapTo(mapTimes.find(candidate => candidate > time) || time);
  }

  function courtStatus(court) {
    if (court.locked) return 'LOCKED';
    const from = new Date(`${mapDate}T${mapFrom}:00+07:00`);
    const to = new Date(`${mapDate}T${mapTo}:00+07:00`);
    const overlapping = availability.filter(slot => slot.courtId === court.id
      && new Date(slot.startAt) < to && new Date(slot.endAt) > from);
    if (overlapping.some(slot => slot.status === 'BOOKED')) return 'BOOKED';
    if (overlapping.some(slot => slot.status === 'BLOCKED')) return 'BLOCKED';
    return 'FREE';
  }

  async function reloadPanelData() {
    const [freshBookings, freshAvailability, freshRules] = await Promise.all([
      cachedApi('/admin/bookings', { force: true }),
      cachedApi(`/court-availability?date=${mapDate}`, { force: true }),
      cachedApi('/admin/courts/price-rules', { force: true }),
    ]);
    setBookings(freshBookings);
    setAvailability(freshAvailability);
    setAllPriceRules(freshRules);
  }

  async function openCourt(item) {
    setSelectedCourt(item);
    setPriceEdit(null);
    setLockConfirmationOpen(false);
    setMessage('');
    const cachedBookings = getCached('/admin/bookings');
    const cachedRules = getCached('/admin/courts/price-rules');
    // Show cached data instantly — skip the loading spinner entirely
    if (cachedBookings) setBookings(cachedBookings);
    if (cachedRules) setAllPriceRules(cachedRules);
    const hasCache = Boolean(cachedBookings && cachedRules);
    if (!hasCache) setDetailsLoading(true);
    try {
      const [freshBookings, freshRules] = await Promise.all([
        cachedApi('/admin/bookings', { ttlMs: 15_000, force: !cachedBookings }),
        cachedApi('/admin/courts/price-rules', { ttlMs: 30_000, force: !cachedRules }),
      ]);
      setBookings(freshBookings);
      setAllPriceRules(freshRules);
    } catch (error) {
      setMessage(error.message);
    } finally {
      setDetailsLoading(false);
    }
  }

  async function run(action, afterSuccess) {
    setMessage('');
    try {
      await action();
      if (afterSuccess) afterSuccess();
      setMessage('Đã cập nhật.');
      await Promise.all([reloadPanelData(), onChanged()]);
    } catch (error) {
      setMessage(error.message);
    }
  }

  async function addCourt(event) {
    event.preventDefault();
    await run(async () => {
      const court = await api('/admin/courts', { method: 'POST', body: courtDraft });
      for (let day = 1; day <= 7; day++) await api(`/admin/courts/${court.id}/price-rules`, {
        method: 'POST', body: { dayOfWeek: day, startTime: '06:00:00', endTime: '23:00:00',
          hourlyPrice: Number(newCourtPrice), validFrom: localDate(new Date()) },
      });
    }, () => setCourtDraft(emptyCourtDraft));
  }

  function startPriceEdit(dayRules, preferredRule) {
    const list = Array.isArray(dayRules) ? dayRules : [dayRules];
    const base = preferredRule ?? list[0];
    const today = localDate(new Date());
    const minValidFrom = list.reduce((min, item) => (item.validFrom > min ? item.validFrom : min), today);
    setPriceEdit({
      rule: base,
      dayOfWeek: base.dayOfWeek,
      rows: list.map(item => ({
        startTime: String(item.startTime).slice(0, 5),
        endTime: String(item.endTime).slice(0, 5),
        hourlyPrice: item.hourlyPrice,
      })),
      effectiveFrom: minValidFrom,
      applyAllDays: false,
      formError: '',
    });
  }

  function updatePriceRow(index, patch) {
    setPriceEdit(current => current ? {
      ...current,
      formError: '',
      rows: current.rows.map((row, idx) => (idx === index ? { ...row, ...patch } : row)),
    } : current);
  }

  function addPriceRow() {
    setPriceEdit(current => {
      if (!current) return current;
      const last = current.rows[current.rows.length - 1];
      const nextStart = last && last.endTime < '23:00' ? last.endTime : '06:00';
      const nextEnd = nextStart < '23:00' ? '23:00' : slotTimes.find(t => t > nextStart) || '23:00';
      return {
        ...current,
        formError: '',
        rows: [...current.rows, { startTime: nextStart, endTime: nextEnd, hourlyPrice: last?.hourlyPrice ?? 120000 }],
      };
    });
  }

  function removePriceRow(index) {
    setPriceEdit(current => current && current.rows.length > 1 ? {
      ...current,
      formError: '',
      rows: current.rows.filter((_, idx) => idx !== index),
    } : current);
  }

  async function changePrice(event) {
    event.preventDefault();
    if (!selectedCourt || !priceEdit || savingPriceRef.current) return;
    const today = localDate(new Date());
    if (!/^\d{4}-\d{2}-\d{2}$/.test(priceEdit.effectiveFrom || '') || priceEdit.effectiveFrom < today) {
      setPriceEdit(current => ({ ...current, formError: 'Vui lòng chọn ngày áp dụng từ hôm nay trở đi.' }));
      return;
    }
    if (priceEdit.rows.some(row => !slotTimes.includes(row.startTime) || !slotTimes.includes(row.endTime)
      || row.startTime >= row.endTime || !Number.isFinite(Number(row.hourlyPrice)) || Number(row.hourlyPrice) <= 0)) {
      setPriceEdit(current => ({ ...current, formError: 'Vui lòng chọn giờ kết thúc sau giờ bắt đầu và nhập giá lớn hơn 0.' }));
      return;
    }
    const sorted = [...priceEdit.rows].sort((a, b) => a.startTime.localeCompare(b.startTime));
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i].startTime < sorted[i - 1].endTime) {
        setPriceEdit(current => current ? { ...current, formError: 'Các khung giờ bạn nhập đang bị trùng nhau. Vui lòng kiểm tra lại.' } : current);
        return;
      }
    }
    savingPriceRef.current = true;
    setSavingPrice(true);
    setPriceEdit(current => ({ ...current, formError: '' }));
    setMessage('');
    let savedRows = 0;
    try {
      for (const row of sorted) {
        const updatedRules = await api(`/admin/courts/${selectedCourt.id}/price-rules/slot-price`, {
          method: 'POST',
          body: {
            dayOfWeek: priceEdit.dayOfWeek,
            startTime: `${row.startTime}:00`,
            endTime: `${row.endTime}:00`,
            hourlyPrice: Number(row.hourlyPrice),
            effectiveFrom: priceEdit.effectiveFrom,
            applyAllDays: priceEdit.applyAllDays,
          },
        });
        savedRows++;
        setAllPriceRules(current => [...current.filter(rule => rule.courtId !== selectedCourt.id), ...updatedRules]);
      }
      setPriceEdit(null);
      setMessage('Đã cập nhật.');
      try {
        await Promise.all([reloadPanelData(), onChanged()]);
      } catch {
        setMessage('Đã lưu giá thành công. Chưa tải lại được dữ liệu; vui lòng tải lại trang.');
      }
    } catch (error) {
      const detail = error.status === 401 || (error.status === 403 && error.code === 'ACCESS_DENIED')
        ? 'Phiên quản trị không còn quyền cập nhật giá. Vui lòng đăng nhập lại tài khoản quản lý.' : error.message;
      setPriceEdit(current => current && ({ ...current, formError: `${savedRows ? `Đã lưu ${savedRows}/${sorted.length} khung giờ. ` : ''}${detail}` }));
    } finally {
      savingPriceRef.current = false;
      setSavingPrice(false);
    }
  }

  async function toggleCourtLock() {
    if (!selectedCourt) return;
    const action = selectedCourt.locked ? 'unlock' : 'lock';
    await run(async () => {
      const updatedCourt = await api(`/admin/courts/${selectedCourt.id}/${action}`, { method: 'POST' });
      setSelectedCourt(updatedCourt);
    }, () => setLockConfirmationOpen(false));
  }

  return <>
    {message && !selectedCourt && <p className="inline-message" role="status">{message}</p>}
    <div className="table-card">
      <div className="section-heading">
        <div><h2>Sơ đồ {courts.length} sân</h2><p>Bấm vào sân để xem người đặt, lịch sử, giá và trạng thái khóa.</p></div>
        <div className="map-controls">
          <label>Ngày<input aria-label="Ngày xem sân" type="date" value={mapDate} onChange={event => setMapDate(event.target.value)}/></label>
          <label>Từ<select aria-label="Giờ bắt đầu" value={mapFrom} onChange={event => changeMapStart(event.target.value)}>{mapTimes.slice(0, -1).map(time => <option key={time}>{time}</option>)}</select></label>
          <label>Đến<select aria-label="Giờ kết thúc" value={mapTo} onChange={event => setMapTo(event.target.value)}>{mapEndTimes.map(time => <option key={time}>{time}</option>)}</select></label>
        </div>
      </div>
      <div className="court-grid">{courts.map(item => {
        const status = courtStatus(item);
        const selected = selectedCourt?.id === item.id;
        const statusLabel = status === 'FREE' ? 'Còn trống'
          : status === 'BOOKED' ? 'Đã đặt'
            : status === 'LOCKED' ? 'Đang khóa' : 'Đã khóa theo giờ';
        return <button type="button" key={item.id} className={`court-card admin-court-picker${selected ? ' selected' : ''}`} onClick={() => openCourt(item)}>
          <div className="court-card-title"><b className="court-code">{item.code}</b><div><h2>{item.name}</h2><p>{item.surface} · {item.indoor ? 'Trong nhà' : 'Ngoài trời'}</p></div><span className={`court-status${status === 'FREE' ? '' : status === 'LOCKED' ? ' locked' : ' busy'}`}>{statusLabel}</span></div>
          <div className={`mini-court-art${status === 'FREE' ? '' : status === 'LOCKED' ? ' busy locked' : ' busy'}`}><div className="mini-court-lines"><i/><i/><i/><i/></div><span>🟡</span></div>
          <div className="court-card-foot"><strong>{money(item.startingPrice)} / giờ</strong><span className="court-select">{selected ? 'Đang xem' : 'Xem chi tiết →'}</span></div>
        </button>;
      })}</div>
    </div>

    {selectedCourt && <div className="court-modal-backdrop" onMouseDown={event => {
      if (event.target === event.currentTarget) setSelectedCourt(null);
    }}>
      <section ref={courtDialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="court-detail-title" className="table-card court-detail-panel">
      <div className="section-heading court-detail-heading"><div><span className="eyebrow">CHI TIẾT SÂN</span><h2 id="court-detail-title">{selectedCourt.code} · {selectedCourt.name}</h2></div><button type="button" className="court-modal-close" aria-label="Đóng cửa sổ nổi" onClick={() => setSelectedCourt(null)}><X size={19} strokeWidth={2.25} aria-hidden="true"/></button></div>
      {message && (message === 'Đã cập nhật.'
        ? <div className="court-success-banner" role="status"><CheckCircle2 size={20} strokeWidth={2.3} aria-hidden="true"/><span>{message}</span></div>
        : <p className="inline-message error" role="alert">{message}</p>)}
      {detailsLoading ? <p role="status">Đang tải chi tiết sân...</p> : <>
        <div className="court-detail-section">
          <div className="section-heading"><div><h3>Lịch đặt sân</h3><p>Thông tin khách, ngày giờ và trạng thái phiếu.</p></div><div className="court-detail-filters"><button type="button" className={bookingFilter === 'upcoming' ? 'active' : ''} onClick={() => setBookingFilter('upcoming')}>Sắp tới</button><button type="button" className={bookingFilter === 'all' ? 'active' : ''} onClick={() => setBookingFilter('all')}>Tất cả</button></div></div>
          {selectedBookings.length === 0 ? <div className="empty-card">{bookingFilter === 'upcoming' ? 'Sân này chưa có lượt đặt sắp tới.' : 'Sân này chưa có phiếu đặt nào.'}</div> : <div className="table-scroll"><table className="court-detail-table"><thead><tr><th>Mã phiếu</th><th>Khách đặt</th><th>Ngày khách đặt</th><th>Ngày, giờ bắt đầu</th><th>Giờ kết thúc</th><th>Trạng thái</th></tr></thead><tbody>{selectedBookings.slice().sort((a, b) => new Date(a.startAt) - new Date(b.startAt)).map(item => <tr key={item.id}><td><b>{item.bookingCode}</b></td><td>{item.guestName}<small>{item.guestPhone}</small></td><td>{localDateTime(item.createdAt)}</td><td>{localDateTime(item.startAt)}</td><td>{new Date(item.endAt).toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit' })}</td><td><span className="badge">{bookingStatusLabel(item.status)}</span></td></tr>)}</tbody></table></div>}
        </div>

        {(() => {
          const today = localDate(new Date());
          const activeOrUpcoming = priceRules.filter(rule => !rule.validTo || rule.validTo >= today);
          const dayGroups = [1, 2, 3, 4, 5, 6, 7]
            .map(day => {
              const dayRules = activeOrUpcoming
                .filter(rule => rule.dayOfWeek === day)
                .sort((a, b) => String(a.startTime).localeCompare(String(b.startTime)));
              if (dayRules.length === 0) return null;
              const currentRules = dayRules.filter(rule => rule.validFrom <= today);
              const pool = currentRules.length > 0 ? currentRules : dayRules;
              const currentSlot = pool.find(rule => {
                const start = String(rule.startTime).slice(0, 5);
                const end = String(rule.endTime).slice(0, 5);
                return start <= nowTime && nowTime < end;
              }) ?? pool[0];
              return { day, dayRules, currentSlot };
            })
            .filter(Boolean);

          return <div className="court-detail-section">
            <div className="section-heading">
              <div><h3>Giá theo ngày và khung giờ</h3><p>Hiển thị giá đang áp dụng theo giờ hiện tại; bấm Chi tiết để xem và chỉnh từng khung giờ.</p></div>
            </div>
            {dayGroups.length === 0 ? <div className="empty-card">Sân này chưa có quy tắc giá đang áp dụng.</div> : <div className="table-scroll"><table className="court-detail-table"><thead><tr><th>Ngày</th><th>Khung giờ</th><th>Giá/giờ</th><th>Hiệu lực</th><th></th></tr></thead><tbody>{dayGroups.map(({ day, dayRules, currentSlot }) => {
              const upcoming = currentSlot.validFrom > today;
              const statusText = upcoming ? 'Sắp áp dụng' : 'Đang áp dụng';
              return <tr key={day}>
                <td>{weekdayNames[day]}</td>
                <td>{String(currentSlot.startTime).slice(0, 5)}–{String(currentSlot.endTime).slice(0, 5)}{dayRules.length > 1 && <small> ({dayRules.length} khung giờ)</small>}</td>
                <td>{money(currentSlot.hourlyPrice)}</td>
                <td>{currentSlot.validFrom}{currentSlot.validTo ? ` đến ${currentSlot.validTo}` : ' trở đi'} <small>({statusText})</small></td>
                <td><button type="button" className="court-action-button" onClick={() => startPriceEdit(dayRules, currentSlot)}>Chi tiết</button></td>
              </tr>;
            })}</tbody></table></div>}
          </div>;
        })()}

        <div className="court-detail-section">
          <div className="section-heading"><div><h3>Khóa sân</h3><p>{selectedCourt.locked ? 'Sân đang bị khóa và khách không thể đặt sân này.' : 'Khóa sân sẽ tạm ngừng nhận mọi lượt đặt mới cho đến khi admin mở lại.'}</p></div></div>
          <div className={`court-lock-panel${selectedCourt.locked ? ' is-locked' : ''}`}>
            <span className="court-lock-state">{selectedCourt.locked ? 'Đang khóa' : 'Đang mở'}</span>
            <button type="button" className={`btn ${selectedCourt.locked ? 'outline' : 'primary'}`} onClick={() => selectedCourt.locked ? toggleCourtLock() : setLockConfirmationOpen(true)}>
              {selectedCourt.locked ? 'Mở lại sân' : 'Khóa sân'}
            </button>
          </div>
        </div>
      </>}
      </section>
    </div>}
    {message === 'Đã cập nhật.' && selectedCourt && createPortal(
      <div className="court-success-toast" role="status">
        <CheckCircle2 size={20} strokeWidth={2.4} aria-hidden="true"/>
        <span>{message}</span>
      </div>,
      document.body,
    )}
    {priceEdit && selectedCourt && createPortal(
      <div className="court-price-modal-backdrop" onMouseDown={event => {
        if (event.target === event.currentTarget && !savingPrice) setPriceEdit(null);
      }}>
        <section className="court-price-modal" role="dialog" aria-modal="true" aria-labelledby="court-price-modal-title">
          <div className="court-price-modal-head">
            <div>
              <span className="eyebrow">{selectedCourt.code} · {selectedCourt.name}</span>
              <h3 id="court-price-modal-title">Chi tiết giá · {weekdayNames[priceEdit.dayOfWeek]}</h3>
            </div>
            <button type="button" className="court-modal-close" disabled={savingPrice} aria-label="Đóng cửa sổ chi tiết giá" onClick={() => setPriceEdit(null)}>
              <X size={18} strokeWidth={2.25} aria-hidden="true"/>
            </button>
          </div>
          {(() => {
            const today = localDate(new Date());
            const dayRules = priceRules.filter(rule => rule.dayOfWeek === priceEdit.dayOfWeek && (!rule.validTo || rule.validTo >= today));
            return dayRules.length > 0 && <div className="court-price-slot-list">
              <span className="court-price-slot-title">Khung giờ hiện có (bấm để chọn nhanh):</span>
              <div className="court-price-slot-chips">
                {dayRules.map(rule => {
                  const start = String(rule.startTime).slice(0, 5);
                  const end = String(rule.endTime).slice(0, 5);
                  const active = priceEdit.rows.some(row => row.startTime === start && row.endTime === end);
                  return <button key={rule.id} type="button" className={`court-price-slot-chip${active ? ' active' : ''}`} onClick={() => updatePriceRow(0, { startTime: start, endTime: end, hourlyPrice: rule.hourlyPrice })}>
                    <span>{start}–{end}</span>
                    <b>{money(rule.hourlyPrice)}</b>
                  </button>;
                })}
              </div>
            </div>;
          })()}
          <form className="court-price-modal-form" onSubmit={changePrice} noValidate aria-busy={savingPrice}>
            <fieldset disabled={savingPrice} style={{ border: 0, padding: 0, margin: 0, minWidth: 0, display: 'contents' }}>
            <div className="court-price-rows">
              {priceEdit.rows.map((row, index) => <div key={index} className="court-price-row-card">
                <div className="court-price-row-head">
                  <span>Khung giờ {index + 1}</span>
                  {priceEdit.rows.length > 1 && <button type="button" className="court-price-row-remove" onClick={() => removePriceRow(index)}>Xóa</button>}
                </div>
                <div className="court-price-time-row">
                  <label>Từ giờ
                    <select value={row.startTime} onChange={event => {
                      const nextStart = event.target.value;
                      const nextEnd = row.endTime <= nextStart ? slotTimes.find(t => t > nextStart) : row.endTime;
                      updatePriceRow(index, { startTime: nextStart, endTime: nextEnd });
                    }}>
                      {slotTimes.slice(0, -1).map(time => <option key={time} value={time}>{time}</option>)}
                    </select>
                  </label>
                  <label>Đến giờ
                    <select value={row.endTime} onChange={event => updatePriceRow(index, { endTime: event.target.value })}>
                      {slotTimes.filter(time => time > row.startTime).map(time => <option key={time} value={time}>{time}</option>)}
                    </select>
                  </label>
                </div>
                <label>Giá mới/giờ (VNĐ)
                  <input autoFocus={index === 0} required type="number" min="1" value={row.hourlyPrice} onChange={event => updatePriceRow(index, { hourlyPrice: event.target.value })}/>
                </label>
              </div>)}
            </div>
            <button type="button" className="btn outline court-price-add-row" onClick={addPriceRow}>+ Thêm khung giờ</button>
            <label>Áp dụng từ ngày
              <input required type="date" min={localDate(new Date())} value={priceEdit.effectiveFrom} onChange={event => setPriceEdit({ ...priceEdit, effectiveFrom: event.target.value })}/>
            </label>
            <div className="court-price-checkbox">
              <input id="court-price-apply-all" type="checkbox" checked={priceEdit.applyAllDays} onChange={event => setPriceEdit({ ...priceEdit, applyAllDays: event.target.checked })}/>
              <label htmlFor="court-price-apply-all">Áp dụng các khung giờ và mức giá này cho tất cả các ngày của sân</label>
            </div>
            {priceEdit.formError && <p className="inline-message error" role="alert">{priceEdit.formError}</p>}
            <div className="court-price-modal-actions">
              <button type="button" className="btn outline" onClick={() => setPriceEdit(null)}>Hủy</button>
              <button type="submit" className="btn primary" disabled={savingPrice}>{savingPrice ? 'Đang lưu giá…' : 'Lưu giá'}</button>
            </div>
            </fieldset>
          </form>
        </section>
      </div>,
      document.body,
    )}
    {lockConfirmationOpen && selectedCourt && createPortal(
      <div className="court-lock-confirmation-backdrop" onMouseDown={event => {
        if (event.target === event.currentTarget) setLockConfirmationOpen(false);
      }}>
        <section ref={lockConfirmationRef} tabIndex={-1} className="court-lock-confirmation" role="alertdialog" aria-modal="true" aria-labelledby="court-lock-confirmation-title" aria-describedby="court-lock-confirmation-message">
          <h3 id="court-lock-confirmation-title">Xác nhận khóa sân</h3>
          {message && message !== 'Đã cập nhật.' && <p className="inline-message error" role="alert">{message}</p>}
          <p id="court-lock-confirmation-message">{activeCourtBookings.length > 0
            ? `Sân này đang có ${activeCourtBookings.length} lượt đặt sắp tới. Khóa sân sẽ ngừng nhận lượt đặt mới; các phiếu hiện có vẫn giữ nguyên. Bạn có chắc chắn muốn khóa không?`
            : 'Bạn có chắc chắn muốn khóa sân này không? Sân sẽ ngừng nhận lượt đặt mới.'}</p>
          <div className="court-lock-confirmation-actions">
            <button type="button" className="btn outline" onClick={() => setLockConfirmationOpen(false)}>Hủy</button>
            <button type="button" className="btn primary" onClick={toggleCourtLock}>Xác nhận khóa</button>
          </div>
        </section>
      </div>, document.body,
    )}

    <form className="detail-card form-grid" onSubmit={addCourt}>
      <h2>Thêm sân mới</h2>
      <label>Mã sân<input required value={courtDraft.code} onChange={event => setCourtDraft({ ...courtDraft, code: event.target.value })} placeholder="S07"/></label>
      <label>Tên sân<input required value={courtDraft.name} onChange={event => setCourtDraft({ ...courtDraft, name: event.target.value })} placeholder="Sân 7"/></label>
      <label>Giá/giờ<input required type="number" min="1" value={newCourtPrice} onChange={event => setNewCourtPrice(event.target.value)}/></label>
      <button className="btn primary">Tạo sân và giá 7 ngày</button>
    </form>
  </>;
}
