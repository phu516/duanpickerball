import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { chromium } from 'file:///C:/Program Files/WindowsApps/OpenAI.CodexPrimaryRuntime.v26-1207-868-0_26.1207.868.0_x64__3k8sg7r9htsxt/dependencies/node/node_modules/playwright/index.mjs';

const browser = await chromium.launch({ executablePath: 'C:/Users/nguye/AppData/Local/ms-playwright/chromium_headless_shell-1217/chrome-headless-shell-win64/chrome-headless-shell.exe', headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await context.newPage();
const errors = [];
page.on('pageerror', error => errors.push(error.message));
const date = new Date(Date.now() + 86400000).toISOString();
const end = new Date(Date.now() + 90000000).toISOString();
const booking = { id: 1, bookingCode: 'PZDEMO12345678', courtName: 'Sân 1', guestName: 'Khách kiểm thử', guestPhone: '0900000001', startAt: date, endAt: end, status: 'CONFIRMED', totalAmount: 120000, depositRequired: 36000, holdExpiresAt: date };
let ticketStatus = 'CONFIRMED';
let historyError = false;
let loggedIn = true;
await page.route('**/api/v1/**', async route => {
  const url = new URL(route.request().url());
  const path = url.pathname.replace('/api/v1', '');
  let data = {};
  let status = 200;
  if (path === '/auth/me') { data = { username: 'qa_customer', fullName: 'Khách kiểm thử' }; if (!loggedIn) {status = 401;data = {code:'LOGIN_REQUIRED',message:'Cần đăng nhập'};} }
  else if (path === '/auth/csrf') data = { headerName: 'X-XSRF-TOKEN', token: 'qa' };
  else if (path === '/guest/cart') data = [];
  else if (path === '/me/bookings') {
    if (historyError) { status = 500; data = { message: 'Lỗi kiểm thử tải lịch sử' }; }
    else {
      const empty = url.searchParams.get('group') === 'completed';
      const index = Number(url.searchParams.get('page')) || 0;
      data = { items: empty ? [] : [{ booking: { ...booking, bookingCode: index ? 'PZSECOND1234567' : booking.bookingCode }, status: 'CONFIRMED' }], page: index, totalPages: empty ? 0 : 2, totalElements: empty ? 0 : 13 };
    }
  }
  else if (path === `/me/bookings/${booking.bookingCode}`) data = { booking: { ...booking, status: ticketStatus }, status: ticketStatus, balance: { totalAmount: 120000, paidAmount: 36000, remainingAmount: 84000, refundedAmount: 0 } };
  else if (path.startsWith('/me/bookings/')) { status = 404;data = { message: 'Không tìm thấy phiếu đặt sân của bạn' }; }
  else if (path === '/hero/banner') data = null;
  else if (path === '/tournament/registration-status') data = {open:false};
  else if (path === '/products' || path === '/courts') data = [];
  await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
});
const output = new URL('./', import.meta.url);
await fs.mkdir(output, {recursive:true});
try {
  await page.goto('http://127.0.0.1:5173/#/my-bookings');
  await page.getByRole('heading',{name:'Lịch đặt sân của tôi',exact:true}).waitFor();
  await page.getByText(booking.bookingCode,{exact:true}).waitFor();
  await page.getByRole('button',{name:'Trang sau',exact:true}).click();
  await page.getByText('PZSECOND1234567',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Trang trước',exact:true}).click();
  await page.getByText(booking.bookingCode,{exact:true}).waitFor();
  await page.screenshot({path: new URL('history-desktop.png',output).pathname.replace(/^\/C:/,'C:'),fullPage:true});
  await page.getByRole('button',{name:'Đã hoàn thành',exact:true}).click();
  await page.getByRole('heading',{name:'Chưa có phiếu trong mục này'}).waitFor();
  await page.getByRole('button',{name:'Tất cả',exact:true}).click();
  await page.getByRole('link',{name:'Xem phiếu đặt sân'}).click();
  await page.getByRole('img',{name:`Mã QR tra cứu phiếu ${booking.bookingCode}`}).waitFor();
  await page.getByText('84.000 ₫',{exact:true}).waitFor();
  assert.equal(await page.locator('.customer-ticket').count(),1);
  await page.screenshot({path: new URL('ticket-desktop.png',output).pathname.replace(/^\/C:/,'C:'),fullPage:true});
  await page.setViewportSize({width:390,height:844});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'ticket fits mobile width');
  await page.screenshot({path: new URL('ticket-mobile.png',output).pathname.replace(/^\/C:/,'C:'),fullPage:true});
  ticketStatus='CANCELLED';
  await page.getByRole('button',{name:'Cập nhật phiếu'}).click();
  await page.getByText('Phiếu đã hủy, không dùng để nhận sân.',{exact:true}).waitFor();
  assert.equal(await page.locator('.customer-ticket img').count(),0);
  await page.goto('http://127.0.0.1:5173/#/my-bookings/PZOTHER');
  await page.getByRole('alert').filter({hasText:'Không tìm thấy phiếu đặt sân của bạn'}).waitFor();
  assert.equal(await page.locator('.customer-ticket').count(),0);
  await page.goto('http://127.0.0.1:5173/#/my-bookings');
  await page.getByText(booking.bookingCode,{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'history fits mobile width');
  await page.screenshot({path: new URL('history-mobile.png',output).pathname.replace(/^\/C:/,'C:'),fullPage:true});
  historyError=true;
  await page.getByRole('button',{name:'Tải lại',exact:true}).click();
  await page.getByRole('alert').filter({hasText:'Lỗi kiểm thử tải lịch sử'}).waitFor();
  assert.equal(await page.locator('.customer-booking-card').count(),0,'failed reload hides stale data');
  historyError=false;
  await page.getByRole('button',{name:'Thử lại',exact:true}).click();
  await page.getByText(booking.bookingCode,{exact:true}).waitFor();
  loggedIn=false;
  await page.reload();
  await page.waitForURL(/#\/login\?next=/);
  assert.equal(await page.locator('.customer-booking-card').count(),0);
  assert.deepEqual(errors,[]);
  console.log('PASS: pagination, filters, empty/error/retry, ticket balance and QR, cancellation, missing/other ticket, mobile width, login protection. UI uses isolated API fixtures.');
} finally { await browser.close(); }
