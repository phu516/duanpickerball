import { CheckCircle2, Clock3, RefreshCw, Save, Search, Swords, Trophy, UsersRound } from 'lucide-react';
import './EloMatchesAdmin.css';

const states = [ ['ALL','Tất cả'], ['READY','Chờ kết quả'], ['COMPLETED','Đã kết thúc'], ['CANCELLED','Đã hủy'] ];
const normalize = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d').replace(/Đ/g,'D').toLowerCase().trim();
const initials = name => String(name || '?').trim().split(/\s+/).filter(Boolean).slice(-2).map(part=>part[0]).join('').toUpperCase();

function Team({ members, name, winner }) {
  const team=members.filter(player=>player.team===name);
  const average=team.length?Math.round(team.reduce((sum,player)=>sum+player.rating,0)/team.length):null;
  return <div className={`elo-result-team${winner?' is-winner':''}`}>
    <div className="elo-result-team-heading"><span>ĐỘI {name}</span>{winner && <b><Trophy size={13}/>Thắng</b>}</div>
    <ul>{team.map(player=><li key={player.playerId}><span className="elo-result-avatar" aria-hidden="true">{initials(player.fullName)}</span><div><strong>{player.fullName}</strong><small>{player.rating} Elo</small></div></li>)}</ul>
    {!team.length && <p className="elo-result-missing">Chưa có thông tin người chơi.</p>}
    {average!==null && <span className="elo-result-average">{average} <span>Elo TB hiện tại</span></span>}
  </div>;
}

export default function EloMatchesAdmin({ matches, mode, onModeChange, status, onStatusChange, search, onSearchChange, scores, onScoreChange, onSave, onRefresh, busy, loading }) {
  const query=normalize(search);
  const filtered=matches.filter(match=>(mode==='ALL'||match.mode===mode) && (status==='ALL'||match.status===status)
    && (!query||normalize(`${match.id} ${(match.members||[]).map(player=>player.fullName).join(' ')}`).includes(query)));
  const count=state=>matches.filter(match=>(mode==='ALL'||match.mode===mode)&&(state==='ALL'||match.status===state)).length;
  const ready=matches.filter(match=>match.status==='READY').length;
  const completed=matches.filter(match=>match.status==='COMPLETED').length;
  return <section className="elo-results-admin" aria-label="Quản lý trận đấu và kết quả">
    <header className="elo-results-header"><div><span className="elo-results-eyebrow"><Swords size={14}/> PICKLEZONE MATCH CENTER</span><h2>Trận đấu &amp; kết quả</h2><p>Theo dõi đội hình, ghi tỷ số và cập nhật Elo sau mỗi trận.</p></div><button type="button" className="btn outline" disabled={busy||loading} onClick={onRefresh}><RefreshCw size={15} className={loading?'elo-results-spin':''}/>{loading?'Đang tải…':'Làm mới'}</button></header>
    <div className="elo-results-summary"><div><span className="elo-results-stat-icon"><Swords size={19}/></span><p><b>{matches.length}</b><span>Tổng số trận</span></p></div><div><span className="elo-results-stat-icon is-waiting"><Clock3 size={19}/></span><p><b>{ready}</b><span>Chờ ghi kết quả</span></p></div><div><span className="elo-results-stat-icon"><CheckCircle2 size={19}/></span><p><b>{completed}</b><span>Đã kết thúc</span></p></div></div>
    <div className="elo-results-toolbar"><label className="elo-results-search"><Search size={17}/><input type="search" aria-label="Tìm trận đấu" placeholder="Tìm mã trận hoặc tên người chơi…" value={search} onChange={event=>onSearchChange(event.target.value)}/></label><label>Chế độ<select aria-label="Chế độ" value={mode} onChange={event=>onModeChange(event.target.value)}><option value="ALL">Tất cả chế độ</option><option value="SINGLES">Đánh đơn · 1 vs 1</option><option value="DOUBLES">Đánh đôi · 2 vs 2</option></select></label></div>
    <div className="elo-results-statuses" role="group" aria-label="Lọc trạng thái trận">{states.map(([key,label])=><button type="button" key={key} aria-pressed={status===key} className={status===key?'is-active':''} onClick={()=>onStatusChange(key)}>{label}<span>{count(key)}</span></button>)}</div>
    <p className="elo-results-count" role="status">{loading?'Đang cập nhật danh sách…':`Hiển thị ${filtered.length} / ${matches.length} trận`}</p>
    <div className="elo-results-list">{filtered.map(match=>{
      const members=match.members||[];
      const draft=scores[match.id]||{};
      const hasBoth=draft.a!==undefined&&draft.a!==''&&draft.b!==undefined&&draft.b!=='';
      const validNumbers=hasBoth&&['a','b'].every(team=>Number.isInteger(Number(draft[team]))&&Number(draft[team])>=0&&Number(draft[team])<=999);
      const tied=validNumbers&&Number(draft.a)===Number(draft.b);
      const done=match.status==='COMPLETED';
      const waiting=match.status==='READY';
      const label=waiting?'Chờ kết quả':done?'Đã kết thúc':'Đã hủy';
      const winner=done?(match.scoreA>match.scoreB?'A':'B'):null;
      const board=<div className="elo-result-body">
        <Team members={members} name="A" winner={winner==='A'}/>
        <div className="elo-result-score"><span>{waiting?'NHẬP TỶ SỐ':done?'KẾT QUẢ':'TRẬN ĐÃ HỦY'}</span><div>{waiting?<>
          <label><span className="elo-score-label">Điểm đội A</span><input type="number" aria-label={`Điểm đội A trận ${match.id}`} inputMode="numeric" min="0" max="999" step="1" required placeholder="–" disabled={busy||loading} value={draft.a??''} onChange={event=>onScoreChange(match.id,'a',event.target.value)}/></label><b aria-hidden="true">:</b><label><span className="elo-score-label">Điểm đội B</span><input type="number" aria-label={`Điểm đội B trận ${match.id}`} inputMode="numeric" min="0" max="999" step="1" required placeholder="–" disabled={busy||loading} value={draft.b??''} onChange={event=>onScoreChange(match.id,'b',event.target.value)}/></label>
        </>:<><strong>{done?match.scoreA:'—'}</strong><b aria-hidden="true">:</b><strong>{done?match.scoreB:'—'}</strong></>}</div><small>Đội A <span>vs</span> Đội B</small></div>
        <Team members={members} name="B" winner={winner==='B'}/>
      </div>;
      return <article className={`elo-result-card elo-result-${match.status.toLowerCase()}`} key={match.id} aria-label={`Trận ${match.id}`}>
        <header><div><span className="elo-result-code">TRẬN <b>#{match.id}</b></span><span className="elo-result-mode"><UsersRound size={13}/>{match.mode==='DOUBLES'?'Đánh đôi · 2 vs 2':'Đánh đơn · 1 vs 1'}</span></div><span className={`elo-result-state is-${match.status.toLowerCase()}`}><i/>{label}</span></header>
        {waiting?<form onSubmit={event=>onSave(event,match)}>{board}<footer><p className={tied||hasBoth&&!validNumbers?'is-error':''}>{tied?'Tỷ số phải có đội thắng.':hasBoth&&!validNumbers?'Nhập điểm nguyên từ 0 đến 999.':'Lưu kết quả để cập nhật Elo cho người chơi.'}</p><button type="submit" className="btn primary" disabled={busy||loading||!validNumbers||tied}><Save size={15}/>{busy?'Đang lưu…':'Lưu kết quả'}</button></footer></form>:<>{board}<footer><p>{done?<><CheckCircle2 size={14}/>Kết quả đã ghi nhận · Elo đã cập nhật</>:'Trận đã hủy, không ghi nhận kết quả.'}</p>{done && <span className="elo-result-winner"><Trophy size={14}/>Đội {winner} chiến thắng</span>}</footer></>}
      </article>;
    })}</div>
    {!loading&&!filtered.length && <div className="elo-results-empty"><Swords size={34}/><h3>{matches.length?'Không tìm thấy trận phù hợp':'Chưa có trận đấu'}</h3><p>{matches.length?'Thử đổi bộ lọc hoặc tìm bằng mã trận, tên người chơi.':'Trận đấu sẽ xuất hiện khi người chơi hoàn tất xác nhận ghép trận.'}</p>{matches.length>0&&<button type="button" className="btn outline" onClick={()=>{onModeChange('ALL');onStatusChange('ALL');onSearchChange('');}}>Xóa bộ lọc</button>}</div>}
  </section>;
}
