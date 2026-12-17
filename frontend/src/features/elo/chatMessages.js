export function mergeChatMessages(current, incoming) {
  if (!incoming.length) return current;
  const byId = new Map(current.map(message => [message.id, message]));
  let changed = false;
  for (const message of incoming) {
    const old = byId.get(message.id);
    if (!old || ['content', 'fullName', 'team', 'createdAt', 'clientMessageId'].some(key => old[key] !== message[key])) {
      byId.set(message.id, message);
      changed = true;
    }
  }
  return changed ? [...byId.values()].sort((a, b) => a.id - b.id) : current;
}

export function chatDisplayMessages(messages, outbox) {
  const saved = new Set(messages.map(message => `${message.playerId}:${message.clientMessageId}`));
  return [...messages.map(message => ({ ...message, delivery: 'sent' })),
    ...outbox.filter(message => !saved.has(`${message.playerId}:${message.clientMessageId}`))]
    .map((message, index, all) => {
      const previous = all[index - 1];
      const interval = previous ? Date.parse(message.createdAt) - Date.parse(previous.createdAt) : -1;
      return { ...message, followup: previous?.playerId === message.playerId && interval >= 0 && interval <= 120000 };
    });
}

// One request at a time preserves send order without locking the composer.
export function createChatOutbox({ send, onChange, onDelivered, onError = () => {} }) {
  let entries = [];
  let running = false;
  let disposed = false;
  const publish = () => { if (!disposed) onChange(entries); };
  async function drain() {
    if (running || disposed) return;
    running = true;
    try {
      while (!disposed) {
        const next = entries.find(entry => entry.delivery === 'queued');
        if (!next) break;
        entries = entries.map(entry => entry.clientMessageId === next.clientMessageId ? { ...entry, delivery: 'sending' } : entry);
        publish();
        try {
          const saved = await send({ clientMessageId: next.clientMessageId, content: next.content });
          if (disposed) break;
          onDelivered(saved);
          entries = entries.filter(entry => entry.clientMessageId !== next.clientMessageId);
          publish();
        } catch (error) {
          if (disposed) break;
          // A live refresh may already have confirmed a saved message whose POST reply was lost.
          if (!entries.some(entry => entry.clientMessageId === next.clientMessageId)) continue;
          entries = entries.map(entry => entry.clientMessageId === next.clientMessageId
            ? { ...entry, delivery: 'failed', error: error.message } : entry);
          publish();
          onError(error);
        }
      }
    } finally { running = false; }
  }
  return {
    enqueue(message) {
      if (disposed || entries.some(entry => entry.clientMessageId === message.clientMessageId)) return;
      entries = [...entries, { ...message, delivery: 'queued' }]; publish(); void drain();
    },
    confirm(clientIds) {
      const confirmed = new Set(clientIds);
      const remaining = entries.filter(entry => !confirmed.has(entry.clientMessageId));
      if (remaining.length !== entries.length) { entries = remaining; publish(); }
    },
    retry(clientId) {
      entries = entries.map(entry => entry.clientMessageId === clientId && entry.delivery === 'failed'
        ? { ...entry, delivery: 'queued', error: null } : entry);
      publish(); void drain();
    },
    discard(clientId) { entries = entries.filter(entry => entry.clientMessageId !== clientId); publish(); },
    dispose() { disposed = true; },
  };
}
