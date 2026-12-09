import { useEffect, useState } from 'react';
import { Banknote, Minus, Plus, QrCode, X } from 'lucide-react';
import { usePlayerAuth } from '../../auth/PlayerAuthContext';
import { orderApi } from '../../orders/api/orderApi';
import { money } from '../../../shared/utils/format';
import ProductPhoto from './ProductPhoto';
import './OnsitePaymentModal.css';

export default function OnsitePaymentModal({ item, variant, initialQuantity = 1, onClose, onSuccess }) {
  const { user } = usePlayerAuth();
  const stock = variant?.stock ?? item?.stock ?? 0;
  const price = variant?.price ?? item?.price ?? 0;
  const [quantity, setQuantity] = useState(() => Math.min(Math.max(1, initialQuantity), Math.max(1, stock)));
  const [paymentMethod, setPaymentMethod] = useState('CASH');
  const [name, setName] = useState(user?.fullName || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const keydown = event => { if (event.key === 'Escape' && !busy) onClose(); };
    document.addEventListener('keydown', keydown);
    return () => document.removeEventListener('keydown', keydown);
  }, [busy, onClose]);

  async function submit(event) {
    event.preventDefault();
    if (busy || stock < 1) return;
    setBusy(true); setError('');
    try {
      const order = await orderApi.instantOnsite({
        variantId: variant?.id ?? item.variantId,
        quantity,
        name: name.trim() || null,
        phone: phone.trim() || null,
        paymentMethod,
      });
      onSuccess(order, quantity);
    } catch (e) {
      setError(e.message || 'Thanh toán thất bại. Vui lòng thử lại.');
    } finally {
      setBusy(false);
    }
  }

  return <div className="onsite-modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget && !busy) onClose(); }}>
    <section role="dialog" aria-modal="true" aria-label={`Thanh toán ${item.name}`} className="onsite-modal">
      <div className="onsite-modal-header">
        <div>
          <span className="eyebrow">MUA TRỰC TIẾP TẠI SÂN</span>
          <h2>Thanh toán nhanh</h2>
        </div>
        <button type="button" aria-label="Đóng" disabled={busy} onClick={onClose}><X size={19}/></button>
      </div>

      <div className="onsite-modal-product">
        <ProductPhoto src={variant?.imageUrl || item.imageUrl} alt={item.name} className="onsite-modal-photo"/>
        <div>
          <strong>{item.name}</strong>
          <small>{variant?.label && variant.label !== 'Mặc định' ? `${variant.label} · ` : ''}{variant?.sku || item.sku} · Còn {stock}</small>
          <b>{money(price)} / sản phẩm</b>
        </div>
      </div>

      <form onSubmit={submit} className="onsite-modal-form">
        <div className="onsite-qty-row">
          <span>Số lượng</span>
          <div className="onsite-qty-control">
            <button type="button" onClick={() => setQuantity(q => Math.max(1, q - 1))} disabled={quantity <= 1 || busy} aria-label="Giảm số lượng"><Minus size={15}/></button>
            <span>{quantity}</span>
            <button type="button" onClick={() => setQuantity(q => Math.min(stock, q + 1))} disabled={quantity >= stock || busy} aria-label="Tăng số lượng"><Plus size={15}/></button>
          </div>
        </div>

        <div className="onsite-pay-methods">
          <label className={`onsite-pay-option ${paymentMethod === 'CASH' ? 'selected' : ''}`}>
            <input type="radio" name="onsitePay" checked={paymentMethod === 'CASH'} onChange={() => setPaymentMethod('CASH')}/>
            <Banknote size={18}/>
            <span>Tiền mặt tại quầy</span>
          </label>
          <label className={`onsite-pay-option ${paymentMethod === 'QR' ? 'selected' : ''}`}>
            <input type="radio" name="onsitePay" checked={paymentMethod === 'QR'} onChange={() => setPaymentMethod('QR')}/>
            <QrCode size={18}/>
            <span>Chuyển khoản QR tại sân</span>
          </label>
        </div>

        <div className="onsite-contact-row">
          <label>Tên khách <span>(không bắt buộc)</span><input value={name} onChange={e => setName(e.target.value)} placeholder="Khách tại sân"/></label>
          <label>Số điện thoại <span>(không bắt buộc)</span><input value={phone} onChange={e => setPhone(e.target.value)} placeholder="09xx xxx xxx"/></label>
        </div>

        {error && <p className="inline-message error" role="alert">{error}</p>}

        <div className="onsite-modal-total">
          <span>Tổng thanh toán</span>
          <strong>{money(price * quantity)}</strong>
        </div>

        <div className="onsite-modal-actions">
          <button type="button" className="btn outline" disabled={busy} onClick={onClose}>Hủy</button>
          <button type="submit" className="btn primary" disabled={busy || stock < 1}>{busy ? 'Đang thanh toán…' : 'Xác nhận thanh toán'}</button>
        </div>
      </form>
    </section>
  </div>;
}
