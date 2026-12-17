export function registrationError(form) {
  if (!/^[A-Za-z0-9_]{3,40}$/.test(form.username.trim())) return 'Tên đăng nhập cần 3–40 ký tự chữ, số hoặc dấu gạch dưới.';
  if (form.fullName.trim().length < 2 || form.fullName.trim().length > 120) return 'Họ tên cần 2–120 ký tự.';
  if (!/^(0\d{9}|\+84\d{9})$/.test(form.phone.trim())) return 'Số điện thoại không hợp lệ.';
  if (form.email.trim().length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) return 'Email không hợp lệ.';
  if (form.password.length < 10 || new TextEncoder().encode(form.password).length > 72) return 'Mật khẩu cần ít nhất 10 ký tự và tối đa 72 byte.';
  return '';
}
