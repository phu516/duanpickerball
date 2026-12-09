import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, RefreshCw } from 'lucide-react';
import { api } from '../../../shared/api/apiClient';
import { notifyProductsChanged, subscribeProductsChanged } from '../../products/api/productApi';
import { bookingStatusLabel } from '../../bookings/bookingLifecycle';
import { localTime } from '../../../shared/utils/format';
import './LoanAccessoriesAdmin.css';

export default function LoanAccessoriesAdmin({ onChanged }) {
  const [data, setData] = useState({ accessories: [], activeLoans: [] });
  const [drafts, setDrafts] = useState({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback((silent = false) => {
    if (!silent) setLoading(true);
    api('/admin/loan-accessories')
      .then(res => {
        setData(res);
        setDrafts(current => {
          const next = { ...current };
          for (const item of res.accessories) {
            if (next[item.variantId] === undefined) next[item.variantId] = String(item.totalStock);
          }
          return next;
        });
        setError('');
      })
      .catch(e => setError(e.message || 'Không tải được dữ liệu phụ kiện mượn.'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load(false);
    const onSync = () => load(true);
    const unsubscribe = subscribeProductsChanged(onSync);
    const timer = window.setInterval(() => { if (document.visibilityState !== 'hidden') load(true); }, 5000);
    window.addEventListener('focus', onSync);
    return () => {
      unsubscribe();
      window.clearInterval(timer);
      window.removeEventListener('focus', onSync);
    };
  }, [load]);

  async function saveStock(item) {
    const target = Number(drafts[item.variantId]);
    if (!Number.isInteger(target) || target < 0) {
      setError('Số lượng phải là số nguyên không âm.');
      return;
    }
    setBusyId(`stock-${item.variantId}`); setError(''); setNotice('');
    try {
      await api(`/admin/loan-accessories/${item.variantId}/stock`, {
        method: 'PATCH',
        body: { totalStock: target },
      });
      setNotice(`Đã cập nhật số lượng “${item.name}” thành ${target}.`);
      notifyProductsChanged();
      await load(true);
      onChanged?.();
    } catch (e) {
      setError(e.message || 'Không thể cập nhật số lượng.');
    } finally {
      setBusyId(null);
    }
  }

  async function markReturned(loan) {
    setBusyId(`return-${loan.bookingId}`); setError(''); setNotice('');
    try {
      await api(`/admin/loan-accessories/bookings/${loan.bookingId}/return`, { method: 'POST' });
      setNotice(`Đã xác nhận trả phụ kiện cho phiếu ${loan.bookingCode}.`);
      notifyProductsChanged();
      await load(true);
      onChanged?.();
    } catch (e) {
      setError(e.message || 'Không thể xác nhận trả phụ kiện.');
    } finally {
      setBusyId(null);
    }
  }

  const totalStock = data.accessories.reduce((s, a) => s + a.totalStock, 0);
  const totalBorrowed = data.accessories.reduce((s, a) => s + a.borrowedQty, 0);
  const totalAvailable = data.accessories.reduce((s, a) => s + a.availableQty, 0);

  return <div className="loan-admin">
    <div className="loan-admin-header">
      <div>
        <h2>Phụ kiện khách hàng mượn</h2>
        <p>Quản lý số lượng vợt &amp; bóng cho mượn miễn phí tại sân. Khách mượn sẽ tự động trừ và hoàn lại khi trả sân.</p>
      </div>
      <button type="button" className="btn outline" disabled={loading} onClick={() => load(false)}><RefreshCw size={16}/> Tải lại</button>
    </div>

    <div className="loan-stats-grid">
      <div className="loan-stat-card"><span>Tổng số lượng kho</span><b>{totalStock}</b></div>
      <div className="loan-stat-card is-borrowed"><span>Khách đang mượn</span><b>{totalBorrowed}</b></div>
      <div className="loan-stat-card is-available"><span>Còn lại sẵn sàng</span><b>{totalAvailable}</b></div>
      <div className="loan-stat-card"><span>Phiếu đang mượn</span><b>{data.activeLoans.length}</b></div>
    </div>

    {notice && <p className="inline-message" role="status"><CheckCircle2 size={16}/> {notice}</p>}
    {error && <p className="inline-message error" role="alert">{error}</p>}

    <div className="table-card">
      <h3>Kho vợt &amp; bóng cho mượn</h3>
      <div className="table-scroll">
        <table>
          <thead><tr><th>Sản phẩm</th><th>Danh mục</th><th>SKU</th><th>Tổng số lượng</th><th>Đang mượn</th><th>Còn lại</th><th>Cập nhật</th></tr></thead>
          <tbody>
            {data.accessories.map(item => {
              const busy = busyId === `stock-${item.variantId}`;
              return <tr key={item.variantId}>
                <td><div className="loan-product-cell">{item.imageUrl && <img src={item.imageUrl} alt=""/>}<strong>{item.name}</strong></div></td>
                <td>{item.category}</td>
                <td>{item.sku}</td>
                <td><input className="loan-stock-input" type="number" min={item.borrowedQty} value={drafts[item.variantId] ?? item.totalStock} onChange={e => setDrafts(c => ({ ...c, [item.variantId]: e.target.value }))}/></td>
                <td><span className="loan-pill borrowed">{item.borrowedQty}</span></td>
                <td><span className="loan-pill available">{item.availableQty}</span></td>
                <td><button type="button" className="order-action order-action-primary" disabled={busy} onClick={() => saveStock(item)}>{busy ? 'Đang lưu…' : 'Lưu số lượng'}</button></td>
              </tr>;
            })}
          </tbody>
        </table>
      </div>
    </div>

    <div className="table-card">
      <h3>Phiếu sân đang mượn vợt &amp; bóng</h3>
      {!data.activeLoans.length ? <p className="loan-empty">Hiện chưa có khách nào đang mượn vợt hay bóng.</p> : (
        <div className="table-scroll">
          <table>
            <thead><tr><th>Mã phiếu</th><th>Khách hàng</th><th>Sân &amp; lịch</th><th>Vợt &amp; bóng đang mượn</th><th>Trạng thái phiếu</th><th>Thao tác</th></tr></thead>
            <tbody>
              {data.activeLoans.map(loan => {
                const busy = busyId === `return-${loan.bookingId}`;
                return <tr key={loan.bookingId}>
                  <td><b>{loan.bookingCode}</b></td>
                  <td><div>{loan.guestName}</div><small>{loan.guestPhone}</small></td>
                  <td><div>{loan.courtName}</div><small>{localTime(loan.startAt)} – {localTime(loan.endAt).slice(0, 5)}</small></td>
                  <td><div className="loan-items-list">{loan.items.map(i => <span key={i.id} className="loan-item-tag">{i.productName} × {i.quantity}</span>)}</div></td>
                  <td><span className="badge">{bookingStatusLabel(loan.bookingStatus)}</span></td>
                  <td><button type="button" className="order-action order-action-complete" disabled={busy} onClick={() => markReturned(loan)}>{busy ? 'Đang xử lý…' : 'Xác nhận đã trả'}</button></td>
                </tr>;
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  </div>;
}
