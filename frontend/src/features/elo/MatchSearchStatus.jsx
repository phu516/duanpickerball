import { Clock3, Crosshair } from 'lucide-react';

export default function MatchSearchStatus({ ticket }) {
  const waited = ticket.waitedSeconds || 0;
  return <div className="elo-search-state">
    <span className="elo-search-orbit"><Crosshair size={32}/></span>
    <h3>Đang tìm bạn cùng sân…</h3>
    <p role="status">Đang tìm người chơi phù hợp với bạn.</p>
    <div className="elo-search-time"><Clock3 size={16} aria-hidden="true"/><span>Đã chờ {Math.floor(waited / 60)} phút {waited % 60} giây</span>{ticket.mode === 'DOUBLES' && <span>· Cần đủ 4 người</span>}</div>
    <span className="elo-waiting-label"><i/> Đang ghép trận</span>
  </div>;
}
