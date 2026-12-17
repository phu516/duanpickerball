import { useEffect, useRef, useState } from 'react';
import { api } from '../../shared/api/apiClient';
import { usePlayerAuth } from '../auth/PlayerAuthContext';
import EloRankBadge from './EloRankBadge';
import './EloPage.css';

import FaceScan from './FaceScan';
import TournamentPromotion from '../tournament/TournamentPromotion';
import MatchTeams from './MatchTeams';
import MatchSearchStatus from './MatchSearchStatus';
import EloMatchRoom from './EloMatchRoom';
import { ArrowRight, Check, CheckCircle2, Clock3, Crosshair, ScanFace, ShieldCheck, Swords, Trophy, UserRound, UsersRound } from 'lucide-react';

const matchModes = [
  { id: 'SINGLES', title: 'Đánh đơn', format: '1 vs 1', description: 'Một đối thủ. Thử thách bản lĩnh.', Icon: UserRound },
  { id: 'DOUBLES', title: 'Đánh đôi', format: '2 vs 2', description: 'Thêm đồng đội. Thêm ăn ý.', Icon: UsersRound },
];

function CourtPreview({ doubles }) {
  return <div className="elo-court-preview" aria-hidden="true">
    <div className="elo-court-lines"><i/><i/><i/><i/></div>
    <div className="elo-court-net"/>
    {(doubles ? ['a1', 'a2', 'b1', 'b2'] : ['a', 'b']).map(position => <span key={position} className={`elo-court-player elo-court-player-${position}`}><UserRound size={17}/></span>)}
    <span className="elo-court-ball"/>
  </div>;
}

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
  const [eligibility, setEligibility] = useState(null);
  const [checkingFace, setCheckingFace] = useState(false);
  const guide = useRef(null);
  useEffect(() => {
    let active = true;
    setProfile(null);
    setVerificationToken('');
    setTicket(null);
    setError('');
    setShowRegistration(false);
    setRegistrationMessage('');
    setEligibility(null);
    guide.current?.close();
    if (user?.username) {
      api('/elo/eligibility').then(value => { if(active) setEligibility(value); }).catch(() => {});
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

  async function beforeIdentify() {
    setCheckingFace(true); setError('');
    try {
      const value=await api('/elo/eligibility');
      setEligibility(value);
      if(value.state==='READY') return true;
      guide.current.showModal();
      return false;
    } catch(err) { setError(err.message); return false; }
    finally { setCheckingFace(false); }
  }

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

  const selectedMode = ticket?.mode || mode;
  const doubles = selectedMode === 'DOUBLES';
  const step = ticket ? 3 : profile ? 2 : 1;

  return <section className="container section elo-page">
    <dialog ref={guide} className="elo-face-guide" aria-labelledby="face-guide-title" onClick={event => { if(event.target===event.currentTarget) guide.current.close(); }}>
      <h2 id="face-guide-title">{eligibility?.state==='NEW_PROFILE' ? 'Bạn chưa đăng ký khuôn mặt' : 'Hồ sơ cần được bổ sung'}</h2>
      <p>{eligibility?.message}</p>
      {eligibility?.state==='NEW_PROFILE' && <p>Bạn chỉ cần tạo hồ sơ và đăng ký khuôn mặt lần đầu trước khi tìm trận.</p>}
      <div className="elo-entry-actions">{eligibility?.state==='NEW_PROFILE' && <button type="button" className="btn primary" onClick={() => { guide.current.close(); setShowRegistration(true); }}>Đăng ký ngay</button>}<button type="button" className="btn outline" onClick={() => guide.current.close()}>Để sau</button></div>
    </dialog>
    <header className="elo-page-heading">
      <div><span className="elo-kicker"><Swords size={14}/> PICKLEZONE MATCH</span><h1>Tìm trận <span>đúng trình.</span></h1><p>Đối thủ vừa tầm, đồng đội ăn ý. Trận đấu tiếp theo bắt đầu từ đây.</p></div>
      <span className="elo-heading-badge"><Crosshair size={17}/> Ghép theo Elo</span>
    </header>
    <TournamentPromotion compact/>
    <ol className="elo-journey" aria-label="Các bước tìm trận">{['Chọn chế độ', 'Xác minh hồ sơ', 'Sẵn sàng vào sân'].map((label, index) => <li key={label} className={index + 1 <= step ? 'is-active' : ''} aria-current={index + 1 === step ? 'step' : undefined}><span>{index + 1 < step ? <Check size={14}/> : `0${index + 1}`}</span>{label}</li>)}</ol>
    {error && <p className="inline-message error" role="alert">{error}</p>}
    <div className="elo-match-layout">
      <div className="elo-match-panel">
        <div className="elo-panel-heading"><span className="elo-section-icon"><Swords size={20}/></span><div><h2>{ticket ? 'Trận đấu của bạn' : 'Bạn muốn chơi thế nào?'}</h2><p>{ticket ? 'Theo dõi đội hình và trạng thái ghép trận.' : 'Chọn chế độ phù hợp với nhịp chơi hôm nay.'}</p></div></div>
        {!ticket && <div className="elo-mode-options" role="group" aria-label="Chế độ thi đấu">{matchModes.map(({ id, title, format, description, Icon }) => <button type="button" key={id} className={`elo-mode-card${mode === id ? ' is-selected' : ''}`} aria-pressed={mode === id} disabled={busy} onClick={() => setMode(id)}>
          <span className="elo-mode-top"><span className="elo-mode-icon"><Icon size={23}/></span><span className="elo-mode-check">{mode === id && <Check size={12}/>}</span></span>
          <span className="elo-mode-title">{title}<b>{format}</b></span><span className="elo-mode-description">{description}</span>
        </button>)}</div>}
        {user === undefined ? <div className="elo-verification-box"><p role="status">Đang kiểm tra tài khoản…</p></div> : !user ? <div className="elo-verification-box"><span className="elo-scan-symbol"><UserRound size={25}/></span><h3>Đăng nhập để vào sân</h3><p>Đăng nhập tài khoản người chơi để xác minh hồ sơ và tìm trận phù hợp.</p><div className="elo-entry-actions"><a className="btn primary" href="#/login?next=/elo">Đăng nhập <ArrowRight size={16}/></a><a className="btn outline" href="#/register">Tạo tài khoản</a></div></div> : <>
          {!ticket && !profile && !showRegistration && <div className="elo-verification-box">
            <span className="elo-scan-symbol"><ScanFace size={28}/></span><h3>Nhận diện bạn, tìm đúng trận</h3><p>Quét khuôn mặt để kết nối hồ sơ Elo của bạn.<br/>Sẵn sàng cho một trận đấu vừa sức?</p>
            {eligibility && eligibility.state!=='READY' && <p className="elo-registration-hint">{eligibility.message}</p>}
            <div className="elo-scan-action"><FaceScan purpose="identify" disabled={checkingFace} beforeScan={beforeIdentify} onStart={() => setError('')} onVerified={identify}/></div>
            {(!eligibility || eligibility.state==='NEW_PROFILE') && <div className="elo-new-player">Chưa có hồ sơ? <button type="button" onClick={() => { setError(''); setShowRegistration(true); }}>Đăng ký Elo ngay <ArrowRight size={14}/></button></div>}
          </div>}
          {!ticket && !profile && showRegistration && <div className="elo-verification-box elo-self-form">
            <span className="elo-scan-symbol"><UserRound size={27}/></span><h3>Tạo hồ sơ, sẵn sàng vào sân</h3><p>Chọn kinh nghiệm chơi rồi quét mặt để khởi tạo Elo.</p>
            <label>Kinh nghiệm chơi<select value={experience} onChange={event => setExperience(event.target.value)}><option value="">Chọn kinh nghiệm của bạn</option><option value="PICKLEBALL">Đã chơi pickleball</option><option value="RACKET">Đã chơi môn dùng vợt</option><option value="SPORT">Đã chơi môn thể thao khác</option><option value="NEW">Chưa chơi thể thao</option></select></label>
            <div className="elo-entry-actions"><FaceScan purpose="enroll" disabled={!experience} onStart={() => setError('')} onVerified={selfRegister}/><button type="button" className="btn text" onClick={() => setShowRegistration(false)}>Quay lại</button></div>
          </div>}
          {profile && registrationMessage && <p className="elo-scan-success" role="status">{registrationMessage}</p>}
          {profile && !ticket && <div className="elo-verification-box elo-player-ready"><span className="elo-scan-symbol"><CheckCircle2 size={28}/></span><span className="elo-verified-label">Đã xác minh hồ sơ</span><h3>{profile.fullName}</h3><div className="elo-player-stats"><div><b>{doubles ? profile.doublesRating : profile.rating}</b><span>Elo {doubles ? 'đôi' : 'đơn'}</span></div><div><EloRankBadge rank={doubles ? profile.doublesRank : profile.rank}/><span>Hạng hiện tại</span></div><div><b>{doubles ? profile.doublesGamesPlayed : profile.gamesPlayed}</b><span>Trận đã chơi</span></div></div><button className="btn primary" disabled={busy} onClick={start}>{busy ? 'Đang vào hàng chờ…' : 'Bắt đầu tìm trận'}<ArrowRight size={16}/></button></div>}
          {ticket && <div className={`elo-ticket-state elo-ticket-${ticket.status.toLowerCase()}`}>
            <span className="elo-ticket-mode"><UsersRound size={15}/>{doubles ? 'Đánh đôi · 2 vs 2' : 'Đánh đơn · 1 vs 1'}</span>
            {ticket.members?.length > 0 && <MatchTeams members={ticket.members} playerId={ticket.playerId} showAcceptance={ticket.status === 'PROPOSED'}/>}
            {ticket.status === 'WAITING' && <MatchSearchStatus ticket={ticket}/>}
            {ticket.status === 'PROPOSED' && <div className="elo-confirmation"><p role="status"><CheckCircle2 size={17}/> {ticket.members.filter(member => member.accepted).length}/{ticket.members.length} đã xác nhận <span><Clock3 size={15}/>{Math.max(0, Math.ceil((ticket.deadline - now) / 1000))} giây</span></p><div className="elo-countdown-track" aria-hidden="true"><i style={{ width: `${Math.max(0, Math.min(100, (ticket.deadline - now) / 300))}%` }}/></div><button className="btn primary" disabled={busy || ticket.accepted || now >= ticket.deadline} onClick={accept}>{ticket.accepted ? 'Đang chờ người chơi xác nhận' : 'Chấp nhận đội hình'}<Check size={16}/></button></div>}
            {ticket.status === 'READY' && <div className="elo-match-result"><CheckCircle2 size={32}/><h3>Đội hình đã sẵn sàng!</h3><p role="status">Mã trận <strong>#{ticket.matchId}</strong>. Hãy báo mã trận cho admin để ghi kết quả.</p></div>}
            {ticket.matchId && <EloMatchRoom key={ticket.matchId} matchId={ticket.matchId}/>}
            {ticket.status === 'COMPLETED' && <div className="elo-match-result"><Trophy size={32}/><h3>Một trận đấu, thêm trải nghiệm</h3><p role="status">Trận #{ticket.matchId} đã ghi nhận kết quả và cập nhật Elo.</p><button className="btn primary" onClick={reset}>Tìm trận mới <ArrowRight size={16}/></button></div>}
            {['WAITING', 'PROPOSED'].includes(ticket.status) && <button className="btn text elo-cancel-search" disabled={busy} onClick={cancel}>Hủy tìm trận</button>}
            {['EXPIRED', 'CANCELLED'].includes(ticket.status) && <div className="elo-match-result"><Clock3 size={30}/><h3>{ticket.status === 'EXPIRED' ? 'Hẹn bạn ở trận tiếp theo' : 'Lượt tìm trận đã kết thúc'}</h3><p role="status">{ticket.status === 'EXPIRED' ? 'Lượt tìm trận đã hết hạn. Hãy quét mặt để tìm lại.' : 'Lượt tìm trận đã kết thúc hoặc trận đã bị hủy.'}</p><button className="btn primary" onClick={reset}>Tìm trận mới <ArrowRight size={16}/></button></div>}
          </div>}
        </>}
        <div className="elo-panel-footnote"><ShieldCheck size={15}/><span>Hồ sơ được xác minh trước khi tham gia tìm trận.</span></div>
      </div>
      <aside className="elo-match-aside">
        <div className="elo-court-card"><span className="elo-court-label"><span/> YOUR NEXT MATCH</span><CourtPreview doubles={doubles}/><div className="elo-court-caption"><span>{doubles ? 'KẾT NỐI ĐỒNG ĐỘI' : 'THỬ THÁCH BẢN THÂN'}</span><h2>{doubles ? 'Đúng cạ. Đẹp trận.' : 'Cân tài. Cân sức.'}</h2><p>{doubles ? 'Bốn người chơi, hai đội cân bằng. Cùng nhau tạo nên những pha bóng hay.' : 'Một đối thủ cùng trình độ. Tự tin thể hiện và tiến bộ qua từng trận đấu.'}</p></div><div className="elo-court-facts"><span><UsersRound size={15}/>{doubles ? '4 người chơi' : '2 người chơi'}</span><span><Crosshair size={15}/>Ghép theo Elo</span></div></div>
        <div className="elo-match-guide"><h3>Một trận hay bắt đầu từ sự cân bằng</h3><div><span><Crosshair size={18}/></span><p><b>Ưu tiên người gần Elo</b>Mở rộng từ 100 lên 200, 300 Elo và không giới hạn sau 2 phút chờ.</p></div><div><span><Clock3 size={18}/></span><p><b>Xác nhận trong 30 giây</b>Trận được tạo khi tất cả cùng sẵn sàng.</p></div><div><span><Trophy size={18}/></span><p><b>Mỗi trận, một bước tiến</b>Elo đơn và đôi được tính riêng biệt.</p></div></div>
      </aside>
    </div>
  </section>;
}

