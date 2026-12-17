import { useEffect, useState } from 'react';
import { orderApi } from '../api/orderApi';
import { money } from '../../../shared/utils/format';
import { orderStatusLabel } from '../../../shared/utils/labels';

export default function OrderTrackingPage() {
  const [orders, setOrders] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    let running = false;
    async function load() {
      if (running || document.hidden) return;
      running = true;
      try {
        const keys = Object.keys(sessionStorage).filter(key => key.startsWith('picklezone.order.'));
        const results = await Promise.allSettled(keys.map(key =>
          orderApi.detail(key.slice('picklezone.order.'.length), sessionStorage.getItem(key))));
        if (!active) return;
        setOrders(results.filter(result => result.status === 'fulfilled').map(result => result.value)
          .sort((a, b) => b.id - a.id));
        setError(results.some(result => result.status === 'rejected')
          ? 'Một số đơn chưa tải được. Hệ thống sẽ tự thử lại.' : '');
      } catch (e) { if (active) setError(e.message); }
      finally { running = false; if (active) setLoading(false); }
    }
    load();
    const timer = window.setInterval(load, 5000);
    window.addEventListener('focus', load);
    return () => { active = false; window.clearInterval(timer); window.removeEventListener('focus', load); };
  }, []);
  return <section className="container section narrow">
    <h1>Theo dõi đơn hàng</h1>
    <p>Các đơn bạn đã đặt trong phiên trình duyệt này.</p>
    {error && <p role="alert" className="inline-message error">{error}</p>}
    {loading && <p role="status">Đang tải đơn hàng…</p>}
    {!loading && !orders.length && !error && <div className="empty-card">Chưa có đơn hàng để theo dõi. <a href="#/products">Đến cửa hàng</a></div>}
    {orders.map(order => <article key={order.id} className="detail-card">
      <div className="detail-top"><h2>{order.orderCode}</h2><span className="badge">{orderStatusLabel(order.status)}</span></div>
      <p>{order.items.map(item => `${item.productName} × ${item.quantity}`).join(', ')}</p>
      <div className="detail-row"><strong>{money(order.totalAmount)}</strong><a className="btn outline"
        href={`#/orders/${order.orderCode}`}>Theo dõi đơn</a></div>
    </article>)}
  </section>;
}
