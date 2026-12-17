import { Crosshair } from 'lucide-react';

export default function MatchSearchStatus({ ticket }) {
  const range = ticket.searchRange === undefined ? 100 : ticket.searchRange;
  const waited = ticket.waitedSeconds || 0;
  const next = waited < 30 ? 30 : waited < 60 ? 60 : waited < 120 ? 120 : null;
  return <div className="elo-search-state">
    <span className="elo-search-orbit"><Crosshair size={32}/></span>
    <h3>Đang tìm bạn cùng sân…</h3>
    <p role="status">{range === 100 ? 'Ưu tiên người chơi gần Elo của bạn.' : 'Đang mở rộng phạm vi Elo để tìm đối thủ…'}</p>
    <div className="elo-search-range"><b>{range === null ? 'Không giới hạn chênh lệch Elo' : `Chênh lệch tối đa ${range} Elo`}</b><span>Đã chờ {Math.floor(waited / 60)} phút {waited % 60} giây{ticket.mode === 'DOUBLES' ? ' · Cần đủ 4 người' : ''}</span></div>
    <p className="elo-search-next">{next ? `Phạm vi mở rộng tiếp ở mốc ${next} giây. ` : ''}Mỗi người có phạm vi riêng theo thời gian chờ. Bạn sẽ xem đội hình và xác nhận trước khi tạo trận.</p>
    <span className="elo-waiting-label"><i/> Đang ghép trận</span>
  </div>;
}
