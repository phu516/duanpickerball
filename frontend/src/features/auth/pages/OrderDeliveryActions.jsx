import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from '../../../shared/api/apiClient';
import { localTime, money } from '../../../shared/utils/format';
import './OrderDeliveryActions.css';

const titles = {
  'delivery-failed': 'Giao thất bại',
  receipt: 'Nhận hàng',
  received: 'Khách đã nhận hàng',
  confirm: 'Xác nhận đơn',
  ship: 'Bắt đầu giao hàng',
  complete: 'Hoàn tất đơn',
  payment: 'Ghi nhận thanh toán',
  'retry-delivery': 'Giao lại',
  'return-requested': 'Nhận hàng trả về',
  'receive-return': 'Xác nhận hàng trả về',
  'cancel-returned': 'Hủy đơn và kiểm tra hoàn tiền',
  'refund-returned': 'Xác nhận đã hoàn tiền',
  history: 'Lịch sử giao hàng',
  'return-item': 'Kiểm nhận hàng trả về',
};

export default function OrderDeliveryActions({ order, busy, onAction, paidAmount = 0, onPayment }) {
  const [action, setAction] = useState(null);
  const [reason, setReason] = useState('');
  const [reference, setReference] = useState('');
  const [quantities, setQuantities] = useState({});
  const [history, setHistory] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [refundDue, setRefundDue] = useState(null);
  const [receiptResult, setReceiptResult] = useState('received');
  const [paymentMethod, setPaymentMethod] = useState('CASH');
  const dialog = useRef(null);
  const submitting = useRef(false);

  useEffect(() => {
    if (!action) return undefined;
    const previous = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialog.current?.focus();
    function keydown(event) {
      if (event.key === 'Escape' && !submitting.current) setAction(null);
      if (event.key !== 'Tab') return;
      const controls = [...dialog.current.querySelectorAll('button:not([disabled]), input, textarea, select')];
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog.current)) {
        event.preventDefault(); last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault(); first?.focus();
      }
    }
    document.addEventListener('keydown', keydown);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener('keydown', keydown);
      previous?.focus();
    };
  }, [action]);

  if (!['HOME_DELIVERY', 'STORE_PICKUP'].includes(order.fulfillmentMethod)) return null;
  const available = {
    SHIPPING: ['receipt'],
    READY_FOR_PICKUP: ['receipt'],
    DELIVERY_FAILED: ['retry-delivery', 'return-requested'],
    RETURN_PENDING: ['receive-return'],
    RETURNED: ['cancel-returned'],
    REFUND_PENDING: ['cancel-returned', 'refund-returned'],
  }[order.status] || [];

  async function open(next) {
    setReason(''); setReference(''); setError(''); setQuantities({});
    setReceiptResult('received'); setPaymentMethod('CASH');
    setAction(next);
    if (next === 'refund-returned') {
      setRefundDue(null); setLoading(true);
      try { setRefundDue((await api(`/admin/orders/${order.id}/refund-due`)).amount); }
      catch (e) { setError(e.message); }
      finally { setLoading(false); }
      return;
    }
    if (next !== 'history') return;
    setHistory([]); setLoading(true);
    try { setHistory(await api(`/admin/orders/${order.id}/delivery-history`)); }
    catch (e) { setError(e.message); }
    finally { setLoading(false); }
  }

  async function submit(event) {
    event.preventDefault();
    if (submitting.current) return;
    submitting.current = true; setLoading(true); setError('');
    try {
      if (action === 'payment') {
        await api('/admin/payments/manual', { method: 'POST', body: {
          orderId: order.id, purpose: 'ORDER', amount: Math.max(0, order.totalAmount - paidAmount),
          method: paymentMethod, reference: reference.trim(),
        } });
        await onPayment();
      } else await onAction(order.id, action === 'receipt' ? receiptResult : action, {
        reason: reason.trim() || 'Admin xác nhận khách đã nhận hàng', reference: reference.trim(),
        sellableQuantities: action === 'receive-return' ? quantities : undefined,
      });
      setAction(null);
    } catch (e) { setError(e.message); }
    finally { submitting.current = false; setLoading(false); }
  }

  return <>
    {available.map(value => <button key={value} type="button" className="order-action order-action-cancel"
      disabled={busy} onClick={() => open(value)}>{titles[value]}</button>)}
    {['CONFIRMED', 'PREPARING', 'SHIPPING', 'READY_FOR_PICKUP', 'RECEIVED'].includes(order.status)
      && paidAmount < Number(order.totalAmount) && <button type="button" className="order-action order-action-primary"
        disabled={busy} onClick={() => open('payment')}>Ghi nhận thanh toán</button>}
    <button type="button" className="order-action order-action-primary" onClick={() => open('history')}>Lịch sử giao hàng</button>
    {action && createPortal(<div className="order-delivery-overlay" onClick={event => {
      if (event.target === event.currentTarget && !loading) setAction(null);
    }}>
      <div className="order-delivery-dialog" role="dialog" aria-modal="true"
        aria-label={titles[action]} tabIndex={-1} ref={dialog}>
        <div className="detail-top"><h2>{titles[action]}</h2><button type="button" className="btn outline" disabled={loading}
          aria-label="Đóng" onClick={() => setAction(null)}>×</button></div>
        <p>Đơn {order.orderCode} · {order.guestName}</p>
        {error && <p role="alert" className="inline-message error">{error}</p>}
        {action === 'history' ? <div>
          {loading && <p>Đang tải lịch sử…</p>}
          {!loading && !history.length && <p>Chưa có thao tác xử lý giao thất bại.</p>}
          {history.map((entry, index) => <div className="order-delivery-event" key={index}>
            <strong>{titles[entry.action?.replace('ORDER_', '').toLowerCase().replaceAll('_', '-')] || entry.action}</strong>
            <p>{entry.reason}</p><small>{entry.username || 'Hệ thống'} · {localTime(entry.createdAt)}</small>
          </div>)}
        </div> : <form className="form-stack" onSubmit={submit}>
          {action === 'receipt' && <label>Kết quả giao hàng<select value={receiptResult} onChange={event => setReceiptResult(event.target.value)}>
            <option value="received">Khách đã nhận hàng</option>
            {order.fulfillmentMethod === 'HOME_DELIVERY' && <option value="delivery-failed">Khách không nhận hàng</option>}
          </select></label>}
          {action === 'payment' && <>
            <p>Ghi nhận khoản đã thu thực tế {money(Math.max(0, order.totalAmount - paidAmount))}</p>
            <label>Phương thức<select value={paymentMethod} onChange={event => setPaymentMethod(event.target.value)}>
              <option value="CASH">Tiền mặt</option><option value="BANK_TRANSFER">Chuyển khoản</option>
            </select></label>
            <label>Mã giao dịch / chứng từ<input required={paymentMethod === 'BANK_TRANSFER'} maxLength={200}
              value={reference} onChange={event => setReference(event.target.value)}/></label>
          </>}
          {action === 'receive-return' && <>
            <p>Chỉ xác nhận khi đã nhận đủ hàng về. Nhập số lượng còn đủ điều kiện bán cho từng sản phẩm. Phần còn lại được ghi nhận là hàng hỏng.</p>
            {order.items.map(item => <label key={item.sku}>{item.productName} · {item.sku} · Đã nhận về {item.quantity}
              <input type="number" min="0" max={item.quantity} step="1" required
                placeholder="Số lượng còn bán được" value={quantities[item.sku] ?? ''}
                onChange={event => setQuantities(current => ({ ...current, [item.sku]: event.target.value === '' ? '' : Number(event.target.value) }))}/>
            </label>)}
          </>}
          {action === 'cancel-returned' && <p>Đơn đã thu tiền sẽ chuyển sang chờ hoàn tiền. Đơn chưa thu tiền sẽ được hủy.</p>}
          {action === 'refund-returned' && <>
            {refundDue !== null && <p><strong>Số tiền còn phải hoàn {money(refundDue)}</strong></p>}
            <p>Chỉ xác nhận sau khi đã hoàn thực tế toàn bộ số tiền còn phải trả cho khách. Thao tác này ghi nhận chứng từ và kết thúc đơn.</p>
            <label>Mã giao dịch / chứng từ hoàn tiền<input required maxLength={200}
              value={reference} onChange={event => setReference(event.target.value)}/></label>
          </>}
          {action !== 'payment' && <label>Lý do và ghi chú<textarea required={action !== 'receipt' || receiptResult === 'delivery-failed'} maxLength={250} value={reason}
            onChange={event => setReason(event.target.value)} placeholder="Ghi rõ lý do và kết quả liên hệ khách"/></label>
          }
          <div className="button-row"><button className="btn primary" disabled={loading
            || (action !== 'payment' && !(action === 'receipt' && receiptResult === 'received') && !reason.trim())
            || (action === 'refund-returned' && (!reference.trim() || refundDue === null))}>{loading ? 'Đang lưu…' : 'Xác nhận'}</button>
            <button className="btn outline" type="button" disabled={loading} onClick={() => setAction(null)}>Đóng</button></div>
        </form>}
      </div>
    </div>, document.body)}
  </>;
}
