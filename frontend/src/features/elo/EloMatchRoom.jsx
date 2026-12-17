import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { MessageCircle, Phone, Send, UserRound, X } from 'lucide-react';
import { api } from '../../shared/api/apiClient';
import './EloMatchRoom.css';

const merge = (current, incoming) => [...new Map([...current, ...incoming].map(item => [item.id, item])).values()].sort((a, b) => a.id - b.id);
const time = value => new Date(value).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' });

export default function EloMatchRoom({ matchId }) {
  const [room, setRoom] = useState(null);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [sendError, setSendError] = useState('');
  const [sending, setSending] = useState(false);
  const [older, setOlder] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [profileId, setProfileId] = useState(null);
  const [copyStatus, setCopyStatus] = useState('');
  const [unread, setUnread] = useState(false);
  const list = useRef(null);
  const profile = useRef(null);
  const lastId = useRef(0);
  const scroll = useRef('bottom');
  const retry = useRef(null);
  const sendingRef = useRef(false);
  const alive = useRef(true);
  const olderRequest = useRef(null);
  const [refresh, setRefresh] = useState(0);
  const path = `/elo/matches/${matchId}`;

  function receive(items) {
    const element = list.current;
    const nearBottom = !element || element.scrollHeight - element.scrollTop - element.clientHeight < 70;
    if (items.some(item => item.id > lastId.current)) {
      if (nearBottom) scroll.current = 'bottom';
      else setUnread(true);
    }
    lastId.current = Math.max(lastId.current, ...items.map(item => item.id));
    setMessages(current => merge(current, items));
  }

  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; olderRequest.current?.abort(); };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let timer;
    let running = false;
    async function load() {
      if (running || controller.signal.aborted || document.hidden) return;
      running = true;
      try {
        const result = await api(`${path}/room?afterId=${lastId.current}`, { signal: controller.signal });
        if (controller.signal.aborted) return;
        const initial = lastId.current === 0;
        setRoom(result);
        if (initial) setOlder(result.hasMore);
        receive(result.messages);
        setError('');
        timer = setTimeout(load, result.hasMore && !initial ? 50 : 2000);
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(err.message);
          if ([401, 403].includes(err.status)) {
            setRoom(null); setMessages([]); setProfileId(null); lastId.current = 0;
          } else timer = setTimeout(load, 4000);
        }
      } finally { running = false; }
    }
    const wake = () => { clearTimeout(timer); void load(); };
    void load();
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('focus', wake);
    return () => {
      controller.abort(); clearTimeout(timer);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('focus', wake);
    };
  }, [path, refresh]);

  useLayoutEffect(() => {
    const element = list.current;
    if (!element) return;
    if (scroll.current === 'bottom') element.scrollTop = element.scrollHeight;
    else if (scroll.current) element.scrollTop = scroll.current.top + element.scrollHeight - scroll.current.height;
    scroll.current = null;
  }, [messages]);

  useEffect(() => {
    if (profileId === null) return;
    setCopyStatus('');
    const dialog = profile.current;
    dialog.showModal();
    return () => dialog.close();
  }, [profileId]);

  async function loadOlder() {
    if (loadingOlder || !messages.length) return;
    setLoadingOlder(true);
    const controller = new AbortController();
    olderRequest.current = controller;
    try {
      const result = await api(`${path}/room?beforeId=${messages[0].id}`, { signal: controller.signal });
      if (!alive.current) return;
      scroll.current = { top: list.current.scrollTop, height: list.current.scrollHeight };
      setMessages(current => merge(current, result.messages));
      setOlder(result.hasMore);
      setError('');
    } catch (err) { if (alive.current && !controller.signal.aborted) setError(err.message); }
    finally { if (alive.current) setLoadingOlder(false); }
  }

  async function send(event) {
    event?.preventDefault();
    const content = draft.trim();
    if (!content || sendingRef.current || room?.readOnly) return;
    sendingRef.current = true;
    setSending(true); setSendError('');
    if (retry.current?.content !== content) retry.current = { clientMessageId: crypto.randomUUID(), content };
    try {
      const message = await api(`${path}/messages`, { method: 'POST', body: retry.current });
      if (!alive.current) return;
      scroll.current = 'bottom';
      // Poll from the previous cursor: a concurrent message may precede this one.
      setMessages(current => merge(current, [message]));
      setUnread(false); setDraft(''); retry.current = null;
    } catch (err) {
      if (alive.current) {
        setSendError(err.message);
        if (err.code === 'MATCH_CHAT_CLOSED') setRefresh(value => value + 1);
      }
    } finally {
      sendingRef.current = false;
      if (alive.current) setSending(false);
    }
  }

  const selected = room?.members.find(member => member.playerId === profileId);
  const phone = selected?.phone?.trim();
  return <section className="elo-room" aria-label="Phòng trò chuyện trận đấu">
    <header className="elo-room-heading"><MessageCircle size={21}/><div><h3>Phòng trận #{matchId}</h3><p>Nhắn tin để hẹn sân và giờ chơi.</p></div><span>{room?.members.length || '…'} thành viên</span></header>
    {error && <p className="elo-room-error" role="alert">{error} <button type="button" onClick={() => setRefresh(value => value + 1)}>Kết nối lại</button></p>}
    {!room && !error && <p role="status">Đang mở phòng trận…</p>}
    {room && <>
      <div className="elo-room-members" aria-label="Thành viên và thông tin liên hệ">{room.members.map(member => <button key={member.playerId} type="button" onClick={() => setProfileId(member.playerId)}><UserRound size={17}/><span>{member.fullName}<small>Đội {member.team}{member.playerId === room.playerId ? ' · Bạn' : ''}</small></span><Phone size={14}/></button>)}</div>
      <div className="elo-room-messages" ref={list} role="log" aria-label="Tin nhắn trong trận" aria-live="polite" aria-relevant="additions" onScroll={() => { const el = list.current; if (el.scrollHeight - el.scrollTop - el.clientHeight < 70) setUnread(false); }}>
        {older && <button type="button" className="elo-room-older" disabled={loadingOlder} onClick={loadOlder}>{loadingOlder ? 'Đang tải…' : 'Xem tin nhắn trước'}</button>}
        {!messages.length && <div className="elo-room-empty"><MessageCircle size={28}/><b>Cùng hẹn một trận hay</b><p>Gửi lời chào và thống nhất thời gian, sân chơi với mọi người.</p></div>}
        {messages.map(message => <article key={message.id} className={`elo-room-message${message.playerId === room.playerId ? ' is-mine' : ''}`}><button type="button" onClick={() => setProfileId(message.playerId)}>{message.fullName}<span> · Đội {message.team}</span></button><p>{message.content}</p><time dateTime={message.createdAt}>{time(message.createdAt)}</time></article>)}
      </div>
      {unread && <button type="button" className="elo-room-new" onClick={() => { list.current.scrollTop = list.current.scrollHeight; setUnread(false); }}>Có tin mới ↓</button>}
      {room.readOnly ? <p className="elo-room-closed" role="status">Trận đã kết thúc. Bạn có thể xem lại cuộc trò chuyện.</p> : <form className="elo-room-compose" onSubmit={send}><label htmlFor={`match-draft-${matchId}`} className="sr-only">Tin nhắn</label><textarea id={`match-draft-${matchId}`} value={draft} maxLength={2000} rows={2} placeholder="Nhắn với những người cùng trận…" disabled={sending} onChange={event => { setDraft(event.target.value); retry.current = null; }} onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void send(); } }}/><div><small>{draft.length}/2000 · Shift + Enter để xuống dòng</small><button type="submit" className="btn primary" disabled={sending || !draft.trim()}><Send size={16}/>{sending ? 'Đang gửi…' : 'Gửi'}</button></div></form>}
      {sendError && <p className="elo-room-error" role="alert">{sendError} Nội dung được giữ lại để bạn thử gửi lại.</p>}
    </>}
    <dialog className="elo-contact" ref={profile} onClose={() => setProfileId(null)} onClick={event => { if (event.target === event.currentTarget) profile.current.close(); }}>
      {selected && <div className="elo-contact-body"><button type="button" className="elo-contact-close" aria-label="Đóng hồ sơ" onClick={() => profile.current.close()}><X size={21}/></button><span className="elo-contact-avatar"><UserRound size={30}/></span><p className="elo-contact-team">Đội {selected.team}{selected.playerId === room.playerId ? ' · Hồ sơ của bạn' : ''}</p><h3>{selected.fullName}</h3><div className="elo-contact-stats"><span><b>{selected.rating}</b>Elo đơn · {selected.gamesPlayed} trận</span><span><b>{selected.doublesRating}</b>Elo đôi · {selected.doublesGamesPlayed} trận</span></div><div className="elo-contact-phone"><span>Số điện thoại liên hệ</span><strong>{phone || 'Chưa bổ sung số điện thoại'}</strong>{phone && <div><a className="btn primary" href={`tel:${phone.replace(/[^+\d]/g, '')}`}><Phone size={16}/>Gọi điện</a><button type="button" className="btn outline" onClick={async () => { try { await navigator.clipboard.writeText(phone); setCopyStatus('Đã sao chép số điện thoại.'); } catch { setCopyStatus('Không thể sao chép. Bạn có thể chọn số ở trên.'); } }}>Sao chép</button></div>}</div><p className="elo-contact-note">Thông tin liên hệ dành cho thành viên cùng trận.</p><p role="status">{copyStatus}</p></div>}
    </dialog>
  </section>;
}
