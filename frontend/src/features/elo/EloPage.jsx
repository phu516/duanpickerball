import { useEffect, useState } from 'react';
import { api } from '../../shared/api/apiClient';
import { usePlayerAuth } from '../auth/PlayerAuthContext';
import EloRankBadge from './EloRankBadge';
import './EloPage.css';

import FaceScan from './FaceScan';
import MatchTeams from './MatchTeams';

export default function EloPage() {
  const { user } = usePlayerAuth();
  const [profile, setProfile] = useState(null);
  const [verificationToken, setVerificationToken] = useState('');
  const [ticket, setTicket] = useState(null);
  const [mode, setMode] = useState('SINGLES');
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [error, setError] = useState('');
  const [showRegistration, setShowRegistration] = useState(false);
  const [registrationMessage, setRegistrationMessage] = useState('');
  const [experience, setExperience] = useState('');
  useEffect(() => {
    let active = true;
    setProfile(null);
    setVerificationToken('');
    setTicket(null);
    setError('');
    setShowRegistration(false);
    setRegistrationMessage('');
    if (user?.username) {
      const saved = sessionStorage.getItem(`elo-ticket:${user.username}`);
      if (saved) api(`/elo/queue/${saved}`).then(value => { if (active) setTicket(value); }).catch(() => { if (active) sessionStorage.removeItem(`elo-ticket:${user.username}`); });
    }
    return () => { active = false; };
  }, [user?.username]);
  useEffect(() => {
    if (!ticket?.ticketId || ['EXPIRED', 'CANCELLED', 'COMPLETED'].includes(ticket.status)) return undefined;
    let active = true;
    const timer = setInterval(() => api(`/elo/queue/${ticket.ticketId}`).then(value => { if (active) setTicket(value); }).catch(err => { if (active) setError(err.message); }), 2000);
    return () => { active = false; clearInterval(timer); };
  }, [ticket?.ticketId, ticket?.status]);
  useEffect(() => {
    if (ticket?.status !== 'PROPOSED') return undefined;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [ticket?.status]);

  async function identify(proof, signal) {
    const found = await api('/elo/identify', { method: 'POST', body: { proof } });
    if (signal.aborted) return;
    setProfile(found.player);
    setVerificationToken(found.token);
  }
  async function selfRegister(proof, signal) {
    let result;
    try {
      result = await api('/elo/self-register', { method: 'POST', body: { experience, proof } });
    } catch (err) {
      if (err.status === 404) throw new Error('Backend đang chạy phiên bản cũ, chưa có chức năng tự đăng ký Elo. Hãy khởi động lại backend rồi quét lại.');
      throw err;
    }
    if (signal.aborted) return;
    setProfile(result.player);
    setVerificationToken(result.token);
    setShowRegistration(false);
    setRegistrationMessage(result.created ? 'Đã tạo hồ sơ Elo thành công!' : 'Đã liên kết hồ sơ Elo hiện có với tài khoản của bạn.');
  }
  async function start() {
    if (busy) return;
    setBusy(true); setError('');
    try {
      const value = await api('/elo/queue', { method: 'POST', body: { verificationToken, mode } });
      sessionStorage.setItem(`elo-ticket:${user.username}`, value.ticketId);
      setTicket(value);
    }
    catch (err) { setProfile(null); setVerificationToken(''); setError(err.message); }
    finally { setBusy(false); }
  }
  async function accept() {
    if (busy) return;
    setBusy(true); setError('');
    try { setTicket(await api(`/elo/queue/${ticket.ticketId}/accept`, { method: 'POST', body: { groupId: ticket.groupId } })); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  function reset() {
    sessionStorage.removeItem(`elo-ticket:${user.username}`);
    setTicket(null); setProfile(null); setVerificationToken(''); setError('');
  }
  async function cancel() {
    if (busy) return;
    setBusy(true); setError('');
    try { await api(`/elo/queue/${ticket.ticketId}`, { method: 'DELETE' }); reset(); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  if (user === undefined) return <section className="container section elo-page"><h1>Tìm trận đúng trình</h1><p role="status">Đang kiểm tra tài khoản…</p></section>;
  if (!user) return <section className="container section elo-page"><h1>Tìm trận đúng trình</h1><div className="detail-card"><h2>Đăng nhập để tìm trận</h2><p>Bạn cần đăng nhập tài khoản người chơi trước khi quét mặt và tìm đối thủ.</p><a className="btn primary" href="#/login?next=/elo">Đăng nhập</a> <a className="btn outline" href="#/register">Đăng ký</a></div></section>;

  return <section className="container section elo-page"><h1>Tìm trận đúng trình</h1><p>Đã có hồ sơ Elo? Quét khuôn mặt để tìm trận. Nếu chưa có, bạn có thể tự đăng ký ngay tại đây.</p>{error && <p className="inline-message error" role="alert">{error}</p>}
    {!ticket && <label className="elo-mode-select">Chế độ thi đấu<select value={mode} disabled={busy} onChange={event => setMode(event.target.value)}><option value="SINGLES">Đánh đơn · 1 vs 1</option><option value="DOUBLES">Đánh đôi · 2 vs 2</option></select></label>}
    {!ticket && !profile && !showRegistration && <div className="detail-card elo-entry-actions"><FaceScan purpose="identify" onStart={() => setError('')} onVerified={identify}/><button type="button" className="btn primary" onClick={() => { setError(''); setShowRegistration(true); }}>Tự đăng ký Elo</button></div>}
    {!ticket && !profile && showRegistration && <div className="detail-card elo-self-form">
      <h2>Tự đăng ký hồ sơ Elo</h2>
      <p>Chọn kinh nghiệm chơi, sau đó quét khuôn mặt để tạo hồ sơ.</p>
      <label>Kinh nghiệm chơi<select value={experience} onChange={event => setExperience(event.target.value)}><option value="">Chọn kinh nghiệm</option><option value="PICKLEBALL">Đã chơi pickleball</option><option value="RACKET">Đã chơi môn dùng vợt</option><option value="SPORT">Đã chơi môn thể thao khác</option><option value="NEW">Chưa chơi thể thao</option></select></label>
      <div className="elo-entry-actions"><FaceScan purpose="enroll" disabled={!experience} onStart={() => setError('')} onVerified={selfRegister}/><button type="button" className="btn outline" onClick={() => setShowRegistration(false)}>Quay lại</button></div>
    </div>}
    {profile && registrationMessage && <p className="elo-scan-success" role="status">{registrationMessage}</p>}
    {profile && !ticket && <div className="detail-card"><p className="elo-scan-success" role="status">✓ Đã quét thành công</p><h2>{profile.fullName}</h2><p>Elo {mode === 'DOUBLES' ? profile.doublesRating : profile.rating} · <EloRankBadge rank={mode === 'DOUBLES' ? profile.doublesRank : profile.rank}/> · {mode === 'DOUBLES' ? profile.doublesGamesPlayed : profile.gamesPlayed} trận {mode === 'DOUBLES' ? 'đôi' : 'đơn'}</p><button className="btn primary" disabled={busy} onClick={start}>{busy ? 'Đang vào hàng chờ…' : 'Bắt đầu tìm trận'}</button></div>}
    {ticket && <div className="detail-card">
      <h2>{ticket.mode === 'DOUBLES' ? 'Đánh đôi · 2 vs 2' : 'Đánh đơn · 1 vs 1'}</h2>
      {ticket.members?.length > 0 && <MatchTeams members={ticket.members} playerId={ticket.playerId} showAcceptance={ticket.status === 'PROPOSED'}/>}
      {ticket.status === 'WAITING' && <p role="status">{ticket.mode === 'DOUBLES' ? 'Đang tìm đủ 4 người có Elo chênh lệch tối đa 100 điểm…' : 'Đang tìm đối thủ trong khoảng 100 Elo…'}</p>}
      {ticket.status === 'PROPOSED' && <><p role="status">Đã xác nhận {ticket.members.filter(member => member.accepted).length}/{ticket.members.length} · Còn {Math.max(0, Math.ceil((ticket.deadline - now) / 1000))} giây</p><button className="btn primary" disabled={busy || ticket.accepted || now >= ticket.deadline} onClick={accept}>{ticket.accepted ? 'Đang chờ người chơi xác nhận' : 'Chấp nhận đội hình'}</button></>}
      {ticket.status === 'READY' && <p role="status">Đã ghép trận #{ticket.matchId}. Hãy báo mã trận cho admin để ghi kết quả.</p>}
      {ticket.status === 'COMPLETED' && <><p role="status">Trận #{ticket.matchId} đã ghi nhận kết quả và cập nhật Elo.</p><button className="btn primary" onClick={reset}>Tìm trận mới</button></>}
      {['WAITING', 'PROPOSED'].includes(ticket.status) && <> <button className="btn outline" disabled={busy} onClick={cancel}>Hủy tìm trận</button></>}
      {['EXPIRED', 'CANCELLED'].includes(ticket.status) && <><p role="status">{ticket.status === 'EXPIRED' ? 'Lượt tìm trận đã hết hạn. Hãy quét mặt để tìm lại.' : 'Lượt tìm trận đã kết thúc hoặc trận đã bị hủy.'}</p><button className="btn primary" onClick={reset}>Tìm trận mới</button></>}
    </div>}
  </section>;
}

