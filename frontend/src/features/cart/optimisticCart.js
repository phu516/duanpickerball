export function createOptimisticCart(api, publish) {
  let confirmed = [];
  let pending = [];
  let opening;
  let tail = Promise.resolve();
  let blocked = false;
  let error = '';

  function emit() {
    const cart = pending.reduce((lines, operation) => {
      const existing = lines.find(line => line.variantId === operation.line.variantId);
      const quantity = (existing?.quantity || 0) + operation.quantity;
      const line = { ...operation.line, ...existing, quantity,
        lineTotal: Number(existing?.unitPrice ?? operation.line.unitPrice) * quantity, pending: true };
      return existing ? lines.map(item => item === existing ? line : item) : [...lines, line];
    }, confirmed);
    publish({ cart, syncing: pending.length > 0, blocked, error });
  }

  function open() {
    if (!opening) {
      opening = api.open().then(lines => { confirmed = lines; blocked = false; error = ''; emit(); })
        .catch(failure => { opening = null; blocked = true; error = failure.message; emit(); throw failure; });
    }
    return opening;
  }

  function add(line, quantity) {
    const operation = { line, quantity };
    pending.push(operation);
    error = '';
    emit();
    tail = tail.then(async () => {
      try {
        await open();
        if (blocked) throw new Error('Chưa xác nhận được giỏ hàng. Vui lòng tải lại giỏ.');
        confirmed = await api.add(line.variantId, quantity);
      } catch (failure) {
        error = failure.message || 'Không thêm được sản phẩm vào giỏ.';
        // A lost response can follow a successful write. Read back instead of replaying it.
        try { confirmed = await api.read(); blocked = false; }
        catch { blocked = true; }
      } finally {
        pending = pending.filter(item => item !== operation);
        emit();
      }
    });
    return tail;
  }

  return { open, add,
    replace(lines) { confirmed = lines; emit(); },
    async refresh() {
      await tail;
      opening = null;
      await open();
    },
    isPending: () => pending.length > 0 || blocked,
  };
}
