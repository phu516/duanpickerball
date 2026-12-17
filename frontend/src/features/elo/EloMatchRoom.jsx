import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { MessageCircle, Phone, Send, UserRound, X } from 'lucide-react';
import { api, apiUrl } from '../../shared/api/apiClient';
import './EloMatchRoom.css';

const merge = (current, incoming) => [...new Map([...current, ...incoming].map(item => [item.id, item])).values()].sort((a, b) => a.id - b.id);
const time = value => new Date(value).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' });

export default function EloMatchRoom({ matchId }) {
  const [room, setRoom] = useState(null);
  const [open, setOpen] = useState(false);
  const [live, setLive] = useState(false);
  const [pending, setPending] = useState(null);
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
  const atBottom = useRef(true);
  const profile = useRef(null);
  const chat = useRef(null);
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
    let queued = false;
    let stream = null;
    let connected = false;
    let denied = false;
    const stopStream = () => { stream?.close(); stream = null; connected = false; setLive(false); };
    function startStream() {
      if (!open || stream || document.hidden || typeof EventSource !== 'function') return;
      stream = new EventSource(apiUrl(`${path}/events`), { withCredentials: true });
      stream.addEventListener('ready', () => { connected = true; setLive(true); wake(); });
      stream.addEventListener('messages-changed', wake);
      stream.onerror = () => { connected = false; setLive(false); wake(); };
    }
    async function load() {
      if (controller.signal.aborted || document.hidden || denied) return;
      if (running) { queued = true; return; }
      running = true;
      clearTimeout(timer);
      let delay = connected ? 10000 : 1000;
      try {
        const result = await api(`${path}/room?afterId=${lastId.current}`, { signal: controller.signal });
        if (controller.signal.aborted) return;
        const initial = lastId.current === 0;
        setRoom(result);
        if (initial) setOlder(result.hasMore);
        receive(result.messages);
        setError('');
        startStream();
        delay = result.hasMore && !initial ? 0 : connected ? 10000 : 1000;
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(err.message);
          if ([401, 403].includes(err.status)) {
            denied = true; stopStream();
            setRoom(null); setMessages([]); setProfileId(null); lastId.current = 0;
          } else delay = 3000;
        }
      } finally {
        running = false;
        if (!controller.signal.aborted && !denied && open) {
          timer = setTimeout(load, queued ? 0 : delay);
          queued = false;
        }
      }
    }
    function wake() {
      clearTimeout(timer);
      if (document.hidden) { stopStream(); return; }
      void load();
    }
    void load();
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('focus', wake);
    return () => {
      controller.abort(); clearTimeout(timer); stopStream();
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('focus', wake);
    };
  }, [path, refresh, open]);

  useLayoutEffect(() => {
    if (!open) return;
    const element = chat.current;
    element.showModal();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    let resizeFrame;
    function resize() {
      const pinned = atBottom.current;
      const viewport = window.visualViewport;
      const edge = window.innerWidth <= 600 ? 12 : 24;
      const height = viewport?.height || window.innerHeight;
      element.style.setProperty('--elo-chat-height', `${Math.max(200, height - edge * 2)}px`);
      element.style.setProperty('--elo-chat-bottom', `${Math.max(edge, window.innerHeight - height - (viewport?.offsetTop || 0) + edge)}px`);
      cancelAnimationFrame(resizeFrame);
      resizeFrame = requestAnimationFrame(() => { if (pinned && list.current) list.current.scrollTop = list.current.scrollHeight; });
    }
    resize();
    window.visualViewport?.addEventListener('resize', resize);
    window.visualViewport?.addEventListener('scroll', resize);
    window.addEventListener('resize', resize);
    return () => {
      element.close();
      document.body.style.overflow = overflow;
      cancelAnimationFrame(resizeFrame);
      window.visualViewport?.removeEventListener('resize', resize);
      window.visualViewport?.removeEventListener('scroll', resize);
      window.removeEventListener('resize', resize);
    };
  }, [open]);

  useLayoutEffect(() => {
    const element = list.current;
    if (!element) return;
    if (scroll.current === 'bottom') element.scrollTop = element.scrollHeight;
    else if (scroll.current) element.scrollTop = scroll.current.top + element.scrollHeight - scroll.current.height;
    scroll.current = null;
  }, [messages, pending, open]);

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
    scroll.current = 'bottom';
    setPending({ ...retry.current, failed: false });
    try {
      const message = await api(`${path}/messages`, { method: 'POST', body: retry.current });
      if (!alive.current) return;
      scroll.current = 'bottom';
      // Poll from the previous cursor: a concurrent message may precede this one.
      setMessages(current => merge(current, [message]));
      setUnread(false); setDraft(''); setPending(null); retry.current = null;
    } catch (err) {
      if (alive.current) {
        setSendError(err.message);
        setPending(current => current ? { ...current, failed: true } : null);
        if (err.code === 'MATCH_CHAT_CLOSED') setRefresh(value => value + 1);
      }
    } finally {
      sendingRef.current = false;
      if (alive.current) setSending(false);
    }
  }

  const selected = room?.members.find(member => member.playerId === profileId);
  const phone = selected?.phone?.trim();
  function closeChat() { profile.current?.close(); chat.current?.close(); }
  return <section className="elo-room-entry" aria-label="Phòng trò chuyện trận đấu">
    <div className="elo-room-launcher"><span className="elo-room-launch-icon"><MessageCircle size={25}/></span><div><h3>Liên lạc cùng người chơi</h3><p>Phòng trận #{matchId}{room ? ` · ${room.members.length} thành viên` : ''}</p></div><button type="button" className="btn primary" aria-haspopup="dialog" onClick={() => { scroll.current = 'bottom'; atBottom.current = true; setOpen(true); }}>Chat{unread && <span className="elo-room-unread-dot" aria-label="Có tin mới"/>}</button></div>
    <dialog className="elo-chat-window" aria-labelledby={`chat-title-${matchId}`} ref={chat} onClose={() => { setOpen(false); setProfileId(null); }} onClick={event => { if (event.target === event.currentTarget) closeChat(); }}>
    <div className="elo-room">
    <header className="elo-room-heading"><MessageCircle size={21}/><div><h3 id={`chat-title-${matchId}`}>Phòng trận #{matchId}</h3><p><i className={live ? 'is-live' : ''}/>{live ? 'Đang kết nối trực tiếp' : 'Đang đồng bộ tin nhắn'}</p></div><span>{room?.members.length || '…'} thành viên</span><button className="elo-chat-close" type="button" aria-label="Đóng chat" onClick={closeChat}><X size={20}/></button></header>
    {error && <p className="elo-room-error" role="alert">{error} <button type="button" onClick={() => setRefresh(value => value + 1)}>Kết nối lại</button></p>}
    {!room && !error && <p role="status">Đang mở phòng trận…</p>}
    {room && <>
      <div className="elo-room-members" aria-label="Thành viên và thông tin liên hệ">{room.members.map(member => <button key={member.playerId} type="button" onClick={() => setProfileId(member.playerId)}><UserRound size={17}/><span>{member.fullName}<small>Đội {member.team}{member.playerId === room.playerId ? ' · Bạn' : ''}</small></span><Phone size={14}/></button>)}</div>
      <div className="elo-room-messages" ref={list} role="log" aria-label="Tin nhắn trong trận" aria-live="polite" aria-relevant="additions" onScroll={() => { const el = list.current; atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 70; if (atBottom.current) setUnread(false); }}>
        {older && <button type="button" className="elo-room-older" disabled={loadingOlder} onClick={loadOlder}>{loadingOlder ? 'Đang tải…' : 'Xem tin nhắn trước'}</button>}
        {!messages.length && <div className="elo-room-empty"><MessageCircle size={28}/><b>Cùng hẹn một trận hay</b><p>Gửi lời chào và thống nhất thời gian, sân chơi với mọi người.</p></div>}
        {messages.map(message => <article key={message.id} className={`elo-room-message${message.playerId === room.playerId ? ' is-mine' : ''}`}><button type="button" onClick={() => setProfileId(message.playerId)}>{message.fullName}<span> · Đội {message.team}</span></button><p>{message.content}</p><time dateTime={message.createdAt}>{time(message.createdAt)}</time></article>)}
        {pending && !messages.some(message => message.clientMessageId === pending.clientMessageId) && <article className={`elo-room-message is-mine is-pending${pending.failed ? ' is-failed' : ''}`}><p>{pending.content}</p><span role="status">{pending.failed ? 'Chưa gửi được · Bấm Gửi để thử lại' : 'Đang gửi…'}</span></article>}
      </div>
      {unread && <button type="button" className="elo-room-new" onClick={() => { list.current.scrollTop = list.current.scrollHeight; setUnread(false); }}>Có tin mới ↓</button>}
      {room.readOnly ? <p className="elo-room-closed" role="status">Trận đã kết thúc. Bạn có thể xem lại cuộc trò chuyện.</p> : <form className="elo-room-compose" onSubmit={send}><label htmlFor={`match-draft-${matchId}`} className="sr-only">Tin nhắn</label><textarea id={`match-draft-${matchId}`} value={draft} maxLength={2000} rows={2} placeholder="Nhắn với những người cùng trận…" disabled={sending} onChange={event => { setDraft(event.target.value); retry.current = null; setPending(null); setSendError(''); }} onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void send(); } }}/><div><small>{draft.length}/2000 · Shift + Enter để xuống dòng</small><button type="submit" className="btn primary" disabled={sending || !draft.trim()}><Send size={16}/>{sending ? 'Đang gửi…' : 'Gửi'}</button></div></form>}
      {sendError && <p className="elo-room-error" role="alert">{sendError} Nội dung được giữ lại để bạn thử gửi lại.</p>}
    </>}
    </div>
    </dialog>
    <dialog className="elo-contact" ref={profile} onClose={() => setProfileId(null)} onClick={event => { if (event.target === event.currentTarget) profile.current.close(); }}>
      {selected && <div className="elo-contact-body"><button type="button" className="elo-contact-close" aria-label="Đóng hồ sơ" onClick={() => profile.current.close()}><X size={21}/></button><span className="elo-contact-avatar"><UserRound size={30}/></span><p className="elo-contact-team">Đội {selected.team}{selected.playerId === room.playerId ? ' · Hồ sơ của bạn' : ''}</p><h3>{selected.fullName}</h3><div className="elo-contact-stats"><span><b>{selected.rating}</b>Elo đơn · {selected.gamesPlayed} trận</span><span><b>{selected.doublesRating}</b>Elo đôi · {selected.doublesGamesPlayed} trận</span></div><div className="elo-contact-phone"><span>Số điện thoại liên hệ</span><strong>{phone || 'Chưa bổ sung số điện thoại'}</strong>{phone && <div><a className="btn primary" href={`tel:${phone.replace(/[^+\d]/g, '')}`}><Phone size={16}/>Gọi điện</a><button type="button" className="btn outline" onClick={async () => { try { await navigator.clipboard.writeText(phone); setCopyStatus('Đã sao chép số điện thoại.'); } catch { setCopyStatus('Không thể sao chép. Bạn có thể chọn số ở trên.'); } }}>Sao chép</button></div>}</div><p className="elo-contact-note">Thông tin liên hệ dành cho thành viên cùng trận.</p><p role="status">{copyStatus}</p></div>}
    </dialog>
  </section>;
}
