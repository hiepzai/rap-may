export const money = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' });
export const paymentStatuses = { paid: 'Đã thanh toán', awaiting_cash: 'Chờ thu tại quầy', refunded: 'Đã hoàn tiền', voided: 'Đã hủy thu tiền' };
const day = new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', weekday: 'short', timeZone: 'Asia/Ho_Chi_Minh' });

export function dayLabel(date) {
  return day.format(new Date(date + 'T12:00:00+07:00'));
}

export function movieLink(movie) { return '#/phim/' + movie; }
export function bookingLink(show) { return '#/dat-ve/' + show; }
export function ticketLink(code) { return '#/ve-cua-toi/' + code; }

export async function api(path, payload) {
  const response = await fetch('/api/' + path, payload === undefined ? undefined : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const result = await response.json();
  if (!response.ok) throw Object.assign(new Error(result.error || 'Yêu cầu chưa hoàn tất. Hãy thử lại.'), { status: response.status });
  return result;
}
