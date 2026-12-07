export function createOptimisticCart(api, publish) {
  let confirmed = [];
  let pending = [];
  let opening;
  let refreshing;
  let tail = Promise.resolve();
  let blocked = false;
  let error = '';
  let generation = 0;
  let uncertain = null;

  function visibleCart() {
    return pending.reduce((lines, operation) => {
      const existing = lines.find(line => line.variantId === operation.line.variantId);
      const quantity = (existing?.quantity || 0) + operation.quantity;
      const line = { ...operation.line, ...existing, quantity,
        lineTotal: Number(existing?.unitPrice ?? operation.line.unitPrice) * quantity, pending: true };
      return existing ? lines.map(item => item === existing ? line : item) : [...lines, line];
    }, uncertain || confirmed);
  }

  function emit() {
    const cart = visibleCart();
    publish({ cart, syncing: pending.length > 0, blocked, error });
  }

  function open() {
    if (!opening) {
      opening = api.open().then(lines => { confirmed = lines; uncertain = null; blocked = false; error = ''; emit(); })
        .catch(failure => { opening = null; blocked = true; error = failure.message; emit(); throw failure; });
    }
    return opening;
  }

  function add(line, quantity) {
    if (blocked) throw new Error('Giỏ chưa được xác nhận. Vui lòng tải lại giỏ trước khi thêm tiếp.');
    if (!Number.isSafeInteger(quantity) || quantity < 1) throw new Error('Số lượng sản phẩm không hợp lệ.');
    const existing = visibleCart().find(item => item.variantId === line.variantId);
    const available = line.available ?? existing?.available;
    if (available !== undefined && (existing?.quantity || 0) + quantity > available) {
      throw new Error('Số lượng trong giỏ vượt quá tồn kho. Vui lòng giảm số lượng.');
    }
    const operation = { line, quantity, done: false };
    const version = generation;
    pending.push(operation);
    error = '';
    emit();
    tail = tail.then(async () => {
      let batch = [];
      try {
        if (operation.done) return;
        if (version !== generation) return;
        await open();
        if (version !== generation) return;
        // Combine rapid clicks on the same SKU into one server write.
        await new Promise(resolve => setTimeout(resolve, 100));
        if (version !== generation) return;
        batch = pending.filter(item => !item.done && item.line.variantId === line.variantId);
        batch.forEach(item => { item.done = true; });
        confirmed = await api.add(line.variantId, batch.reduce((sum, item) => sum + item.quantity, 0));
      } catch (failure) {
        if (version !== generation) return;
        error = failure.message || 'Không thêm được sản phẩm vào giỏ.';
        // A lost response can follow a successful write. Read back instead of replaying it.
        try {
          if (version !== generation) return;
          confirmed = await api.read(); uncertain = null; blocked = false;
        }
        catch {
          uncertain = visibleCart().map(item => ({ ...item, pending: false, unconfirmed: true }));
          blocked = true; generation++; pending = [];
        }
      } finally {
        pending = pending.filter(item => item !== operation && !batch.includes(item));
        emit();
      }
    });
    return tail;
  }

  function refresh() {
    if (refreshing) return refreshing;
    refreshing = tail.then(() => {
      opening = null;
      return open();
    }).finally(() => { refreshing = null; });
    return refreshing;
  }

  async function enqueue(line, quantity) {
    const version = generation;
    if (blocked) await refresh();
    if (version !== generation) throw new Error('Tài khoản đã thay đổi. Vui lòng thử lại trên tài khoản hiện tại.');
    add(line, quantity);
  }

  async function submit(line, quantity) {
    const version = generation;
    if (blocked) await refresh();
    if (version !== generation) throw new Error('Tài khoản đã thay đổi. Vui lòng thử lại.');
    await add(line, quantity);
    if (version !== generation || error) throw new Error(error || 'Chưa thể xác nhận giỏ hàng. Vui lòng kiểm tra giỏ.');
  }

  return { open, add, enqueue, submit, refresh,
    cancelPending() { generation++; pending = []; },
    replace(lines) { confirmed = lines; emit(); },
    isPending: () => pending.length > 0 || blocked,
  };
}
