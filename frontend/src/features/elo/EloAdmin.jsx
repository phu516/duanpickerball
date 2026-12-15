import { useEffect, useState } from 'react';
import { CheckCircle2, Trash2 } from 'lucide-react';
import FaceScan from './FaceScan';
import { api } from '../../shared/api/apiClient';
import EloRankBadge from './EloRankBadge';
import MatchTeams from './MatchTeams';
import './EloPage.css';

const emptyForm = { fullName: '', phone: '', experience: '', pickleballMonths: '', otherSport: '' };
const validName = /^[\p{L}\p{M}](?:[\p{L}\p{M} .'-]*[\p{L}\p{M}])?$/u;
const validPhone = /^(?:0[0-9]{9}|\+84[0-9]{9})$/;
const utcDate = value => value ? new Date(`${value}Z`) : null;
const displayDate = value => value ? utcDate(value).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) : 'Chưa có trận';

function validatePlayer(form, players) {
  const errors = {};
  if (!validName.test(form.fullName.trim()) || form.fullName.trim().length > 120) errors.fullName = 'Họ tên chỉ được chứa chữ và dấu cách hợp lệ.';
  if (!validPhone.test(form.phone.trim())) errors.phone = 'Nhập 10 chữ số bắt đầu bằng 0 hoặc +84.';
  else if (players.some(player => player.phone?.replace(/^\+84/, '0') === form.phone.trim().replace(/^\+84/, '0'))) errors.phone = 'Số điện thoại đã có hồ sơ Elo.';
  if (!form.experience) errors.experience = 'Chọn kinh nghiệm chơi.';
  if (form.experience === 'PICKLEBALL' && (form.pickleballMonths === '' || Number(form.pickleballMonths) < 0 || Number(form.pickleballMonths) > 600)) errors.pickleballMonths = 'Nhập số tháng từ 0 đến 600.';
  if (['RACKET', 'SPORT'].includes(form.experience) && !form.otherSport.trim()) errors.otherSport = 'Nhập môn thể thao đã chơi.';
  return errors;
}
const sections = [
  ['registration', 'Đăng ký Elo'],
  ['players', 'Danh sách người chơi'],
  ['matches', 'Trận đấu và kết quả'],
];

export default function EloAdmin() {
  const [players, setPlayers] = useState([]);
  const [matches, setMatches] = useState([]);
  const [matchMode, setMatchMode] = useState('ALL');
  const [scores, setScores] = useState({});
  const [faceDuplicates, setFaceDuplicates] = useState([]);
  const [message, setMessage] = useState('');
  const [createdPlayer, setCreatedPlayer] = useState('');
  const [section, setSection] = useState('registration');
  const [form, setForm] = useState(emptyForm);
  const [proof, setProof] = useState(null);
  const [duplicateMessage, setDuplicateMessage] = useState('');
  const [facePlayerId, setFacePlayerId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState({});
  const [phoneServerError, setPhoneServerError] = useState('');
  const [playerSearch, setPlayerSearch] = useState('');
  const [inactiveDays, setInactiveDays] = useState('all');
  const [eraseTarget, setEraseTarget] = useState(null);
  const [eraseReason, setEraseReason] = useState('');
  const [eraseError, setEraseError] = useState('');
  const fieldErrors = validatePlayer(form, players);
  const visiblePlayers = players.filter(player => {
    const query = playerSearch.trim().toLocaleLowerCase('vi-VN');
    if (query && !`${player.fullName} ${player.phone || ''}`.toLocaleLowerCase('vi-VN').includes(query)) return false;
    if (inactiveDays === 'all') return true;
    const lastActivity = utcDate(player.lastPlayedAt || player.createdAt);
    return lastActivity && lastActivity.getTime() <= Date.now() - Number(inactiveDays) * 86400000;
  });

  async function erasePlayer(event) {
    event.preventDefault();
    if (!eraseTarget || eraseReason.trim().length < 5 || busy) return;
    setBusy(true); setEraseError('');
    try {
      await api(`/admin/elo/players/${eraseTarget.id}`, { method: 'DELETE', body: { reason: eraseReason.trim() } });
      setEraseTarget(null); setEraseReason('');
      await load();
      setMessage('Đã xóa dữ liệu Elo và khuôn mặt của người chơi. Lịch sử trận được giữ dưới tên ẩn danh.');
    } catch (err) { setEraseError(err.message); }
    finally { setBusy(false); }
  }

  function changeField(field, value) {
    setForm(current => ({ ...current, [field]: value }));
    setTouched(current => ({ ...current, [field]: true }));
    if (field === 'phone') setPhoneServerError('');
  }

  function changeSection(next) {
    setCreatedPlayer('');
    setForm(emptyForm);
    setProof(null);
    setDuplicateMessage('');
    setFacePlayerId(null);
    setMessage('');
    setTouched({});
    setPhoneServerError('');
    setSection(next);
  }

  async function savePlayer(event) {
    event.preventDefault(); setMessage('');
    if (!facePlayerId) {
      setTouched({ fullName: true, phone: true, experience: true, pickleballMonths: true, otherSport: true });
      if (Object.keys(fieldErrors).length || phoneServerError) return;
    }
    if (!proof) { setMessage('Hãy quét khuôn mặt trước khi lưu hồ sơ.'); return; }
    setBusy(true);
    try {
      if (facePlayerId) {
        await api(`/admin/elo/players/${facePlayerId}/face`, { method: 'POST', body: { scanToken: proof } });
        setMessage('Đã cập nhật khuôn mặt cho người chơi.');
      } else {
        await api('/admin/elo/players', { method: 'POST', body: {
          ...form, pickleballMonths: form.experience === 'PICKLEBALL' ? Number(form.pickleballMonths) : null,
          otherSport: ['RACKET', 'SPORT'].includes(form.experience) ? form.otherSport.trim() : null, scanToken: proof,
        } });
        setCreatedPlayer(form.fullName.trim());
      }
      setForm(emptyForm); setProof(null); setDuplicateMessage(''); setFacePlayerId(null); setTouched({}); setPhoneServerError('');
      await load();
    } catch (err) {
      if (err.code === 'PHONE_EXISTS') setPhoneServerError('Số điện thoại đã có hồ sơ Elo.');
      else if (err.code === 'FACE_EXISTS') { setDuplicateMessage(err.message); setProof(null); }
      else setMessage(err.message);
    }
    finally { setBusy(false); }
  }

  async function load() {
    try {
      const [playerList, duplicates, matchList] = await Promise.all([api('/admin/elo/players'), api('/admin/elo/face-duplicates'), api('/admin/elo/matches')]);
      setPlayers(playerList);
      setFaceDuplicates(duplicates);
      setMatches(matchList);
    } catch (err) { setMessage(err.message); }
  }
  async function saveScore(event, match) {
    event.preventDefault();
    const score = scores[match.id];
    if (busy || score?.a == null || score?.b == null || score.a === '' || score.b === '') return;
    if (Number(score.a) === Number(score.b)) { setMessage('Tỷ số phải có đội thắng.'); return; }
    setBusy(true); setMessage('');
    try {
      await api(`/admin/elo/matches/${match.id}/score`, { method: 'PUT', body: { a: Number(score.a), b: Number(score.b) } });
      await load(); setMessage(`Đã ghi kết quả trận #${match.id} và cập nhật Elo.`);
    } catch (err) { setMessage(err.message); }
    finally { setBusy(false); }
  }
  useEffect(() => { load(); }, []);

  return <div className="tournament-admin">
    <nav className="tabs tournament-subtabs elo-subtabs" aria-label="Các phần quản lý Elo">
      {sections.map(([key, label]) => <button key={key} type="button" aria-current={section === key ? 'page' : undefined} className={section === key ? 'active' : ''} onClick={() => changeSection(key)}>{label}</button>)}
    </nav>
    {message && <p className="inline-message" role="status">{message}</p>}
    {section === 'matches' && <div className="elo-admin-matches">
      <div className="elo-entry-actions"><label>Chế độ<select value={matchMode} onChange={event => setMatchMode(event.target.value)}><option value="ALL">Tất cả</option><option value="SINGLES">Đánh đơn</option><option value="DOUBLES">Đánh đôi</option></select></label><button className="btn outline" disabled={busy} onClick={load}>Làm mới</button></div>
      {matches.filter(match => matchMode === 'ALL' || match.mode === matchMode).map(match => <article className="table-card" key={match.id}>
        <h2>Trận #{match.id} · {match.mode === 'DOUBLES' ? 'Đánh đôi 2 vs 2' : 'Đánh đơn 1 vs 1'}</h2>
        <p>{match.status === 'READY' ? 'Chờ kết quả' : match.status === 'COMPLETED' ? `Đã kết thúc · ${match.scoreA} – ${match.scoreB}` : 'Đã hủy'}</p>
        <MatchTeams members={match.members}/>
        {match.status === 'READY' && <form className="elo-score-form" onSubmit={event => saveScore(event, match)}>
          {['a', 'b'].map(team => <label key={team}>Điểm đội {team.toUpperCase()}<input type="number" min="0" max="999" step="1" required disabled={busy} value={scores[match.id]?.[team] ?? ''} onChange={event => setScores(current => ({ ...current, [match.id]: { ...current[match.id], [team]: event.target.value } }))}/></label>)}
          <button className="btn primary" disabled={busy}>Lưu kết quả</button>
        </form>}
      </article>)}
      {!matches.some(match => matchMode === 'ALL' || match.mode === matchMode) && <p>Chưa có trận đấu.</p>}
    </div>}
    {section === 'registration' && createdPlayer && <div className="table-card elo-created-card" role="status">
      <CheckCircle2 className="elo-created-icon" size={56} aria-hidden="true"/>
      <h2>Đã tạo hồ sơ thành công!</h2>
      <p>Hồ sơ Elo của <strong>{createdPlayer}</strong> đã được lưu. Người chơi có thể quét khuôn mặt để tìm trận.</p>
      <button type="button" className="btn primary" onClick={() => changeSection('registration')}>Tạo hồ sơ mới</button>
    </div>}
    {section === 'registration' && !createdPlayer && <form className="table-card elo-admin-form" onSubmit={savePlayer} noValidate>
      <div className="elo-form-intro">
        <span className="eyebrow">HỒ SƠ NGƯỜI CHƠI</span>
        <h2>{facePlayerId ? 'Quét lại khuôn mặt' : 'Đăng ký Elo'}</h2>
        <p>{facePlayerId ? 'Cập nhật khuôn mặt để người chơi tiếp tục tìm trận.' : 'Nhập thông tin, quét khuôn mặt rồi lưu hồ sơ để bắt đầu tìm trận.'}</p>
      </div>
      <div className="elo-form-steps" aria-label="Các bước đăng ký">
        <span><b>01</b> Thông tin</span><span><b>02</b> Quét khuôn mặt</span><span><b>03</b> Lưu hồ sơ</span>
      </div>
      {facePlayerId ? <p className="elo-rescan-note">Người chơi: <strong>{players.find(player => player.id === facePlayerId)?.fullName}</strong></p> : <div className="elo-form-fields">
        <label>Họ tên<input maxLength="120" value={form.fullName} aria-invalid={Boolean(touched.fullName && fieldErrors.fullName)} aria-describedby={touched.fullName && fieldErrors.fullName ? 'elo-name-error' : undefined} onChange={event => changeField('fullName', event.target.value)}/>{touched.fullName && fieldErrors.fullName && <span id="elo-name-error" className="elo-field-error">{fieldErrors.fullName}</span>}</label>
        <label>Số điện thoại<input type="tel" maxLength="16" value={form.phone} aria-invalid={Boolean(touched.phone && (fieldErrors.phone || phoneServerError))} aria-describedby={touched.phone && (fieldErrors.phone || phoneServerError) ? 'elo-phone-error' : undefined} onChange={event => changeField('phone', event.target.value)}/>{touched.phone && (fieldErrors.phone || phoneServerError) && <span id="elo-phone-error" className="elo-field-error">{phoneServerError || fieldErrors.phone}</span>}</label>
        <label>Kinh nghiệm<select value={form.experience} aria-invalid={Boolean(touched.experience && fieldErrors.experience)} onChange={event => changeField('experience', event.target.value)}><option value="">Chọn kinh nghiệm</option><option value="PICKLEBALL">Đã chơi pickleball</option><option value="RACKET">Đã chơi môn dùng vợt (cầu lông, tennis...)</option><option value="SPORT">Đã chơi môn thể thao khác</option><option value="NEW">Chưa chơi thể thao</option></select>{touched.experience && fieldErrors.experience && <span className="elo-field-error">{fieldErrors.experience}</span>}</label>
        {form.experience === 'PICKLEBALL' && <label>Số tháng chơi pickleball<input type="number" min="0" max="600" value={form.pickleballMonths} aria-invalid={Boolean(touched.pickleballMonths && fieldErrors.pickleballMonths)} onChange={event => changeField('pickleballMonths', event.target.value)}/>{touched.pickleballMonths && fieldErrors.pickleballMonths && <span className="elo-field-error">{fieldErrors.pickleballMonths}</span>}</label>}
        {['RACKET', 'SPORT'].includes(form.experience) && <label>Môn đã chơi<input maxLength="120" placeholder="Ví dụ: cầu lông" value={form.otherSport} aria-invalid={Boolean(touched.otherSport && fieldErrors.otherSport)} onChange={event => changeField('otherSport', event.target.value)}/>{touched.otherSport && fieldErrors.otherSport && <span className="elo-field-error">{fieldErrors.otherSport}</span>}</label>}
      </div>}
      <div className="elo-form-scan">
        <div><span className="eyebrow">XÁC MINH KHUÔN MẶT</span><h3>{proof ? 'Đã sẵn sàng lưu hồ sơ' : 'Quét khuôn mặt người chơi'}</h3><p>Vui lòng để khuôn mặt ở giữa khung hình, nơi đủ ánh sáng.</p></div>
        <div className="button-row"><FaceScan purpose="enroll" disabled={busy} onStart={() => { setProof(null); setDuplicateMessage(''); setMessage(''); }} onVerified={async proofValue => {
        const result = await api('/admin/elo/face-check', { method: 'POST', body: { proof: proofValue, excludePlayerId: facePlayerId } });
        if (result.duplicate) {
          setProof(null);
          const owners = result.matches.slice(0, 5).map(match => `#${match.id} ${match.fullName}`).join(', ');
          const additional = result.matches.length > 5 ? ` và ${result.matches.length - 5} hồ sơ khác` : '';
          setDuplicateMessage(`Khuôn mặt này đã có trong hồ sơ Elo ${owners}${additional}. Không thể đăng ký lại.`);
        } else {
          setDuplicateMessage('');
          setProof(result.scanToken);
        }
      }}/>
        {facePlayerId && <button type="button" className="btn outline" onClick={() => changeSection('players')}>Hủy</button>}
        </div>
      </div>
      {duplicateMessage && <p className="inline-message error" role="alert">{duplicateMessage}</p>}
      {proof && <p className="elo-scan-success" role="status">✓ Đã quét thành công</p>}
      <div className="elo-form-footer"><span>{proof ? 'Khuôn mặt đã xác minh' : 'Hoàn tất quét để lưu hồ sơ'}</span><button className="btn primary" disabled={busy || !proof}>{facePlayerId ? 'Lưu khuôn mặt' : 'Tạo hồ sơ Elo'}</button></div>
    </form>}
    {section === 'players' && faceDuplicates.length > 0 && <div className="inline-message error" role="status"><strong>Phát hiện {faceDuplicates.length} cặp hồ sơ có khuôn mặt trùng:</strong> {faceDuplicates.map(pair => `#${pair.firstId} ${pair.firstName} / #${pair.secondId} ${pair.secondName}`).join('; ')}. Vui lòng kiểm tra trước khi xử lý dữ liệu Elo.</div>}
    {section === 'players' && <div className="table-card">
      <h2>Hồ sơ Elo</h2>
      <div className="elo-player-filters">
        <label>Tìm người chơi<input type="search" placeholder="Tên hoặc số điện thoại" value={playerSearch} onChange={event => setPlayerSearch(event.target.value)}/></label>
        <label>Thời gian không chơi<select value={inactiveDays} onChange={event => setInactiveDays(event.target.value)}><option value="all">Tất cả</option><option value="180">Từ 180 ngày</option><option value="365">Từ 365 ngày</option></select></label>
      </div>
      <div className="table-scroll"><table><thead><tr><th>Tên</th><th>SĐT</th><th>Kinh nghiệm</th><th>Elo đơn</th><th>Rank đơn</th><th>Số trận đơn</th><th>Elo đôi / Số trận</th><th>Lần chơi gần nhất</th><th>Thao tác</th></tr></thead><tbody>
        {visiblePlayers.map(player => <tr key={player.id}><td>{player.fullName}</td><td>{player.phone}</td><td>{player.experience === 'PICKLEBALL' ? `Pickleball ${player.pickleballMonths} tháng` : player.otherSport || player.experience}</td><td>{player.rating}</td><td><EloRankBadge rank={player.rank}/></td><td>{player.gamesPlayed}</td><td>{player.doublesRating} / {player.doublesGamesPlayed}</td><td>{player.lastPlayedAt ? displayDate(player.lastPlayedAt) : <>Chưa có trận<br/><small>Tạo hồ sơ {displayDate(player.createdAt)}</small></>}</td><td><div className="elo-player-actions"><button type="button" className="btn primary elo-rescan-button" onClick={() => { changeSection('registration'); setFacePlayerId(player.id); setMessage('Mở camera để quét lại khuôn mặt.'); }}>Quét lại</button><button type="button" className="btn elo-erase-button" onClick={() => { setEraseTarget(player); setEraseReason(''); setEraseError(''); }}><Trash2 size={14} aria-hidden="true"/> Xóa dữ liệu</button></div></td></tr>)}
      </tbody></table></div>
    </div>}
    {eraseTarget && <div className="elo-erase-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !busy) setEraseTarget(null); }}>
      <form className="elo-erase-dialog" role="dialog" aria-modal="true" aria-labelledby="elo-erase-title" onSubmit={erasePlayer} onKeyDown={event => { if (event.key === 'Escape' && !busy) setEraseTarget(null); }}>
        <h2 id="elo-erase-title">Xóa dữ liệu Elo</h2>
        <p><strong>{eraseTarget.fullName}</strong> · {eraseTarget.gamesPlayed} trận đã chơi</p>
        <p>Hệ thống sẽ xóa dữ liệu khuôn mặt, gỡ liên kết tài khoản và ẩn hồ sơ. Lịch sử trận được giữ dưới tên ẩn danh. Người chơi có thể đăng ký Elo mới sau này.</p>
        <label>Lý do xóa<textarea autoFocus value={eraseReason} maxLength={500} minLength={5} required placeholder="Ví dụ: Người chơi không còn tham gia" onChange={event => setEraseReason(event.target.value)}/></label>
        {eraseError && <p className="inline-message error" role="alert">{eraseError}</p>}
        <div className="elo-erase-actions"><button type="button" className="btn outline" disabled={busy} onClick={() => setEraseTarget(null)}>Hủy</button><button type="submit" className="btn primary" disabled={busy || eraseReason.trim().length < 5}>{busy ? 'Đang xóa…' : 'Xác nhận xóa'}</button></div>
      </form>
    </div>}
  </div>;
}
