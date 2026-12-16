import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Banknote, Check, CircleHelp, House, MapPin, QrCode, Store } from 'lucide-react';
import { useCart } from '../../../app/providers';
import { usePlayerAuth } from '../../auth/PlayerAuthContext';
import ProductPhoto from '../../products/components/ProductPhoto';
import { productApi } from '../../products/api/productApi';
import { orderApi } from '../api/orderApi';
import { money, orderTokenKey } from '../../../shared/utils/format';
import { navigate } from '../../../app/router';
import { bookingProofs, checkoutRequest, rememberOrderCheckout, loadCheckoutContext } from '../orderCheckout';
import { paymentQr } from '../../payments/paymentQr';
import { mobileBankCheckoutOs } from '../../payments/mobileBank';
import './CheckoutPage.css';

export default function CheckoutPage() {
  const phoneCheckout = Boolean(mobileBankCheckoutOs());
  const { cart, setCart, cartLoading, cartSyncing, cartBlocked, isCartPending } = useCart();
  const { user } = usePlayerAuth();
  const [form, setForm] = useState({ name: '', phone: '', email: '', deliveryAddress: '', bookingCode: '' });
  const [mode, setMode] = useState('onsite');
  const [paymentMethod, setPaymentMethod] = useState('QR');
  const [channelSupport, setChannelSupport] = useState({ onsite: true, home: true });
  const [playing, setPlaying] = useState([]);
  const [contextLoading, setContextLoading] = useState(true);
  const [contextError, setContextError] = useState('');
  const [contextAttempt, setContextAttempt] = useState(0);
  const [quoteError, setQuoteError] = useState('');
  const [editContact, setEditContact] = useState(false);
  const [quoting, setQuoting] = useState(false);
  const [quoteAttempt, setQuoteAttempt] = useState(0);
  const submitting = useRef(false);
  const [error, setError] = useState('');
  const [quote, setQuote] = useState(null);
  const [busy, setBusy] = useState(false);
  const requestKey = useRef(crypto.randomUUID());
  const total = cart.reduce((sum, item) => sum + Number(item.lineTotal), 0);
  const count = cart.reduce((sum, item) => sum + item.quantity, 0);

  useEffect(() => {
    let active = true;
    setContextLoading(true); setContextError('');
    loadCheckoutContext(orderApi.context, bookingProofs(sessionStorage)).then(context => {
      if (!active) return;
      setPlaying(context.bookings);
      const only = context.bookings.length === 1 ? context.bookings[0] : null;
      setForm(current => ({ ...current, name: current.name || context.name || only?.name || '',
        phone: current.phone || context.phone || only?.phone || '', email: current.email || context.email || '', bookingCode: only?.bookingCode || '' }));
    }).catch(() => {
      if (!active) return;
      setPlaying([]); setForm(current => ({ ...current, bookingCode: '' }));
      setContextError('Chưa tải được thông tin sân nhận hàng. Hiện đơn sẽ nhận tại quầy; bạn có thể thử tải lại thông tin sân.');
    })
      .finally(() => { if (active) setContextLoading(false); });
    return () => { active = false; };
  }, [contextAttempt]);

  useEffect(() => {
    if (!cart.length) { setChannelSupport({ onsite: true, home: true }); return undefined; }
    let active = true;
    productApi.list().then(products => {
      if (!active) return;
      const items = cart.map(line => products.find(p => p.variants?.some(v => v.sku === line.sku))).filter(Boolean);
      if (!items.length) return;
      const onsite = items.every(p => {
        const opts = p.fulfillmentOptions || [];
        return opts.includes('STORE_PICKUP') || opts.includes('COURT_DELIVERY');
      });
      const home = items.every(p => (p.fulfillmentOptions || []).includes('HOME_DELIVERY'));
      setChannelSupport({ onsite, home });
      if (onsite && !home) setMode('onsite');
      else if (home && !onsite) setMode('home');
    }).catch(() => {});
    return () => { active = false; };
  }, [cart]);

  useEffect(() => {
    if (!user) return;
    setForm(current => ({ ...current, name: current.name || user.fullName || '', phone: current.phone || user.phone || '' }));
  }, [user]);

  const method = mode === 'home' ? 'HOME_DELIVERY' : form.bookingCode && form.bookingCode !== 'PICKUP' ? 'COURT_DELIVERY' : 'STORE_PICKUP';
  useEffect(() => {
    setQuote(null);
    if (!cart.length || cartLoading || cartSyncing || cartBlocked) return undefined;
    let active = true;
    setQuote(null); setQuoting(true); setQuoteError('');
    orderApi.quote(method).then(value => { if (active) setQuote({ ...value, fulfillmentMethod: method }); })
      .catch(failure => { if (active) setQuoteError(failure.message); })
      .finally(() => { if (active) setQuoting(false); });
    return () => { active = false; };
  }, [method, cart, quoteAttempt, cartLoading, cartSyncing, cartBlocked]);
  const quoteReady = !cartLoading && !cartSyncing && !cartBlocked && quote?.fulfillmentMethod === method;

  async function submit(event) {
    event.preventDefault();
    if (isCartPending() || submitting.current || contextLoading || !quoteReady || quoting) return;
    if (mode === 'onsite' && playing.length > 1 && !form.bookingCode) {
      setError('Vui lòng chọn sân nhận hàng hoặc nhận tại quầy.'); return;
    }
    submitting.current = true; setBusy(true); setError('');
    try {
      const request = checkoutRequest(form, mode, sessionStorage);
      if (mode === 'home' && paymentMethod === 'COD') {
        const order = await orderApi.create(request, requestKey.current);
        sessionStorage.setItem(orderTokenKey(order.orderCode), order.guestAccessToken);
        rememberOrderCheckout({ order, payment: null, paymentError: '', paymentMethod: 'COD' });
        setCart([]); navigate(`/orders/${order.orderCode}`);
        return;
      }
      const result = await orderApi.checkout(request, requestKey.current);
      sessionStorage.setItem(orderTokenKey(result.order.orderCode), result.order.guestAccessToken);
      rememberOrderCheckout(result);
      if (result.payment && !phoneCheckout) paymentQr.prepare(result.payment).catch(() => {});
      setCart([]); navigate(`/orders/${result.order.orderCode}`);
    } catch (failure) { setError(failure.message); }
    finally { submitting.current = false; setBusy(false); }
  }

  function field(name, value) {
    if (submitting.current) return;
    const selectedBooking = name === 'bookingCode' ? playing.find(booking => booking.bookingCode === value) : null;
    setForm(current => ({ ...current, [name]: value,
      ...(selectedBooking ? { name: current.name || selectedBooking.name, phone: current.phone || selectedBooking.phone } : {}) }));
    requestKey.current = crypto.randomUUID();
  }
  function selectMode(value) {
    if (submitting.current) return;
    if (value === 'onsite' && !channelSupport.onsite) return;
    if (value === 'home' && !channelSupport.home) return;
    setMode(value); setError(''); requestKey.current = crypto.randomUUID();
  }
  const channelConflict = cart.length > 0 && !channelSupport.onsite && !channelSupport.home;
  const showContact = mode === 'home' || editContact || !form.name.trim() || !/^[0-9+() .-]{9,16}$/.test(form.phone);

  return <section className="container section checkout-page">
    <div className="checkout-heading">
      <a href="#/cart" className="checkout-back"><ArrowLeft size={16}/> Quay lại giỏ hàng</a>
      <span className="eyebrow">PICKLEZONE SHOP · THANH TOÁN AN TOÀN</span>
      <h1>Hoàn tất đơn hàng</h1>
      <p>Mua nhanh tại sân hoặc chọn giao hàng về nhà.</p>
    </div>

    {(cartSyncing || cartBlocked) && <p role="status">Vui lòng chờ giỏ hàng đồng bộ hoặc tải lại giỏ trước khi thanh toán.</p>}
    {error && <p className="inline-message error" role="alert">{error}</p>}
    {quoteError && <p className="inline-message error" role="alert">{quoteError}</p>}
    {channelConflict && <p className="inline-message error" role="alert">Giỏ hàng đang có cả sản phẩm chỉ bán tại sân và sản phẩm chỉ bán online. Vui lòng quay lại giỏ hàng để tách đơn.</p>}
    {contextError && <div className="inline-message" role="status"><p>{contextError}</p><button type="button" className="btn outline" disabled={contextLoading || busy} onClick={() => setContextAttempt(value => value + 1)}>Tải lại thông tin sân</button></div>}
    {!cart.length ? <div className="checkout-empty"><p>Giỏ hàng đang trống, hãy chọn sản phẩm trước khi thanh toán.</p><a className="btn primary" href="#/products">Xem sản phẩm <ArrowRight size={16}/></a></div>
      : <div className="checkout-layout">
        <form className="checkout-form" onSubmit={submit}>
          <fieldset className="checkout-fields" disabled={busy || contextLoading}>
          <section className="checkout-panel">
            <div className="checkout-section-title"><span>01</span><div><h2>Bạn muốn nhận hàng ở đâu?</h2><p>Chọn cách nhận trước khi thanh toán.</p></div></div>
            <div className="fulfillment-options checkout-modes">
              {[['onsite', 'Mua tại sân', 'Nhận tại sân đang chơi hoặc tại quầy', Store, channelSupport.onsite], ['home', 'Giao về nhà', 'Nhận hàng tại địa chỉ của bạn', House, channelSupport.home]].map(([value, title, detail, Icon, allowed]) => <label key={value} className={`fulfillment-choice ${mode === value ? 'selected' : ''} ${!allowed ? 'disabled' : ''}`}>
                <input type="radio" name="checkoutMode" checked={mode === value} disabled={!allowed} onChange={() => selectMode(value)}/>
                <span className="fulfillment-icon"><Icon size={19}/></span><span className="fulfillment-copy"><b>{title}</b><small>{allowed ? detail : 'Không áp dụng cho sản phẩm trong giỏ'}</small></span><span className="fulfillment-check"><Check size={14}/></span>
              </label>)}
            </div>
            {channelSupport.onsite && !channelSupport.home && <div className="checkout-pickup-note"><MapPin size={17}/><span>Sản phẩm trong giỏ thuộc nhóm bán trực tiếp tại sân (nhận tại quầy hoặc giao ra sân).</span></div>}
            {!channelSupport.onsite && channelSupport.home && <div className="checkout-pickup-note"><House size={17}/><span>Sản phẩm trong giỏ thuộc nhóm bán hàng online (giao về nhà).</span></div>}
            {contextLoading && <p role="status">Đang lấy thông tin nhận hàng…</p>}
            {mode === 'onsite' && !contextLoading && <>
              {playing.length > 0 ? <label className="checkout-address-field">Nơi nhận hàng <i>*</i><select required value={form.bookingCode} onChange={event => field('bookingCode', event.target.value)}>{playing.length > 1 && <option value="">Chọn sân hoặc quầy</option>}{playing.map(booking => <option key={booking.bookingCode} value={booking.bookingCode}>{booking.courtName} · {booking.bookingCode}</option>)}<option value="PICKUP">Nhận tại quầy</option></select></label>
                : <div className="checkout-pickup-note"><MapPin size={17}/><span>Nhận hàng tại quầy PickleZone.</span></div>}
              {!showContact && <div className="checkout-contact-preview"><p>{form.name} · {form.phone}</p><button type="button" className="btn outline" onClick={() => setEditContact(true)}>Sửa thông tin</button></div>}
            </>}
          </section>
          {showContact && <section className="checkout-panel">
            <div className="checkout-section-title"><span>02</span><div><h2>Thông tin liên hệ</h2><p>Để chúng tôi xác nhận và cập nhật tình trạng đơn hàng.</p></div></div>
            <div className="checkout-contact-grid">
              <label>Họ và tên <i>*</i><input autoComplete="name" required value={form.name} onChange={e => field('name', e.target.value)} placeholder="Tên người nhận"/></label>
              <label>Số điện thoại <i>*</i><input autoComplete="tel" inputMode="tel" required pattern="[0-9+() .-]{9,16}" value={form.phone} onChange={e => field('phone', e.target.value)} placeholder="09xx xxx xxx"/></label>
              <label className="checkout-full-field">Email <span>(không bắt buộc)</span><input autoComplete="email" type="email" value={form.email} onChange={e => field('email', e.target.value)} placeholder="ban@example.com"/></label>
            </div>
          </section>}


          {mode === 'home' && <>
            <section className="checkout-panel"><div className="checkout-section-title"><span>03</span><div><h2>Địa chỉ nhận hàng</h2></div></div>
              <label className="checkout-address-field">Địa chỉ giao hàng <i>*</i><textarea autoComplete="street-address" required rows="3" value={form.deliveryAddress} onChange={event => field('deliveryAddress', event.target.value)} placeholder="Số nhà, tên đường, phường/xã, tỉnh/thành phố"/></label>
            </section>
            <section className="checkout-panel"><div className="checkout-section-title"><span>04</span><div><h2>Phương thức thanh toán</h2><p>Chọn hình thức thanh toán khi giao hàng về nhà.</p></div></div>
              <div className="fulfillment-options checkout-modes">
                {[['QR', phoneCheckout ? 'Chọn ngân hàng' : 'Thanh toán QR', phoneCheckout ? 'Mở ứng dụng ngân hàng để xác nhận thanh toán' : 'Quét mã QR chuyển khoản ngay sau khi đặt', phoneCheckout ? Banknote : QrCode], ['COD', 'Nhận hàng mới thanh toán', 'Thanh toán tiền mặt khi nhận hàng (COD)', Banknote]].map(([value, title, detail, Icon]) => <label key={value} className={`fulfillment-choice ${paymentMethod === value ? 'selected' : ''}`}>
                  <input type="radio" name="paymentMethod" checked={paymentMethod === value} onChange={() => { if (!submitting.current) { setPaymentMethod(value); requestKey.current = crypto.randomUUID(); } }}/>
                  <span className="fulfillment-icon"><Icon size={19}/></span><span className="fulfillment-copy"><b>{title}</b><small>{detail}</small></span><span className="fulfillment-check"><Check size={14}/></span>
                </label>)}
              </div>
            </section>
          </>}
          </fieldset>
          <div className="checkout-trust-note"><CircleHelp size={16}/><span>Phí giao hàng và tổng tiền cuối cùng sẽ được xác nhận trước khi đặt đơn.</span></div>
          <div className="checkout-form-actions">
            {!quoting && !quoteReady ? <button type="button" className="btn outline" disabled={busy} onClick={() => setQuoteAttempt(value => value + 1)}>Thử lại kiểm tra giá</button> : <span>{quoting ? 'Đang kiểm tra giá…' : 'Đã kiểm tra giá và phí nhận hàng'}</span>}
            <button className="btn primary" disabled={!cart.length || busy || contextLoading || quoting || !quoteReady || channelConflict}>{busy ? (mode === 'home' && paymentMethod === 'COD' ? 'Đang đặt hàng…' : 'Đang chuẩn bị thanh toán…') : (mode === 'home' && paymentMethod === 'COD' ? 'Đặt hàng (Thanh toán khi nhận)' : phoneCheckout ? 'Chọn ngân hàng' : 'Thanh toán QR')} <ArrowRight size={17}/></button>
          </div>
        </form>

        <aside className="checkout-summary">
          <div className="checkout-summary-heading"><div><span className="eyebrow">ĐƠN HÀNG CỦA BẠN</span><h2>Tóm tắt</h2></div><span className="checkout-count">{count} món</span></div>
          <div className="checkout-summary-items">{cart.map(item => <div className="checkout-summary-item" key={item.itemId}>
            <ProductPhoto src={item.imageUrl} alt={item.productName} className="checkout-item-photo"/>
            <div><b>{item.productName}</b><small>{item.variantLabel && item.variantLabel !== 'Mặc định' ? item.variantLabel : item.sku} · SL {item.quantity}</small></div>
            <strong>{money(item.lineTotal)}</strong>
          </div>)}</div>
          <div className="checkout-summary-lines"><div><span>Tạm tính</span><b>{money(total)}</b></div><div><span>Giao hàng</span><span>{quote ? money(quote.deliveryFee) : 'Xác nhận sau'}</span></div></div>
          <div className="checkout-summary-total"><span>Tổng thanh toán</span><strong>{quote ? money(quote.totalAmount) : money(total)}</strong></div>
          {!quote && <p className="checkout-quote-hint">Đang xác nhận tổng tiền theo cách nhận hàng đã chọn.</p>}
          <div className="checkout-secure"><Check size={15}/><span>Thông tin đơn hàng được bảo vệ an toàn.</span></div>
        </aside>
      </div>}
  </section>;
}
