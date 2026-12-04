// Keep delayed list requests from replacing a booking saved more recently.
export function createBookingSync() {
  let revision = 0;
  let latestLoad = 0;
  const pending = new Set();

  return {
    isPending: id => pending.has(id),
    async load(request, apply) {
      const startedAt = revision;
      const loadId = ++latestLoad;
      const isCurrent = () => startedAt === revision && loadId === latestLoad && pending.size === 0;
      try {
        const bookings = await request();
        if (isCurrent()) apply(bookings);
      } catch (error) {
        if (isCurrent()) throw error;
      }
    },
    async update(id, request, apply) {
      if (pending.has(id)) return;
      pending.add(id);
      revision++;
      try {
        const booking = await request();
        revision++;
        apply(booking);
      } finally {
        pending.delete(id);
      }
    },
  };
}
