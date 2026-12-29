import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Banknote, CalendarDays, CreditCard, Landmark, Printer, Ticket, TicketCheck, Wallet } from 'lucide-react';
import { EmptyState, OrderSummary, PaymentSelector, PriceBreakdown, readPaymentEvidence, StatusBadge } from '@cop-store/ui';
import { api, dayLabel, money, paymentStatuses, ticketLink } from './model';

const paymentIcons = { bank: Landmark, card: CreditCard, wallet: Wallet, cash: Banknote };

function SeatMap({ map, selected, onSelect }) {
  const occupied = new Set(map.unavailable);
  return (
    <>
      <div className="screen">Màn hình</div>
      <div className="seat-map" role="group" aria-label="Sơ đồ ghế">
        {Object.entries(map.rows).map(([row, seats]) => (
          <div className="seat-row" key={row}>
            <span className="row-name" aria-hidden="true">{row}</span>
            {seats.map((seat) => (
              <button className="seat" type="button" key={seat} aria-label={'Ghế ' + seat + (occupied.has(seat) ? ' đã đặt' : '')}
                aria-pressed={selected.includes(seat)} disabled={occupied.has(seat)} onClick={() => onSelect(seat)}>
                {seat.slice(1)}
              </button>
            ))}
            <span className="row-name end-row" aria-hidden="true">{row}</span>
          </div>
        ))}
      </div>
      <div className="seat-legend">
        <span><i /> Ghế trống</span><span><i className="chosen" /> Đang chọn</span><span><i className="occupied" /> Đã đặt</span>
      </div>
    </>
  );
}

export function Booking({ screening, movie, methods, notify }) {
  const [map, setMap] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [selected, setSelected] = useState([]);
  const [method, setMethod] = useState('bank');
  const [walletBalance, setWalletBalance] = useState(null);
  const [paying, setPaying] = useState(false);
  const [requestId] = useState(() => crypto.randomUUID());
  const refreshing = useCallback(async () => {
    setLoadError('');
    try {
      const nextMap = await api('screenings/' + screening.id + '/seats');
      setMap(nextMap);
      setSelected((seats) => seats.filter((seat) => !nextMap.unavailable.includes(seat)));
    } catch (error) {
      setLoadError(error.message);
    }
  }, [screening.id]);

  useEffect(() => { void refreshing(); }, [refreshing]);
  useEffect(() => {
    if (method !== 'wallet') return;
    let current = true;
    void api('payment/wallet').then(({ balance }) => { if (current) setWalletBalance(balance); })
      .catch(() => { if (current) setWalletBalance(null); });
    return () => { current = false; };
  }, [method]);

  function chooseSeat(seat) {
    if (!selected.includes(seat) && selected.length >= 6) {
      notify('Mỗi lượt có thể đặt tối đa 6 ghế.', true);
      return;
    }
    setSelected((current) => {
      if (current.includes(seat)) return current.filter((value) => value !== seat);
      return current.length < 6 ? [...current, seat] : current;
    });
  }

  async function submit(event) {
    event.preventDefault();
    if (!selected.length || paying || loadError) return;
    const evidence = readPaymentEvidence(new FormData(event.currentTarget), method);
    setPaying(true);
    try {
      const ticket = await api('bookings', {
        screening: screening.id, seats: selected, method, requestId, ...evidence,
      });
      notify('Đã xác nhận đặt ' + ticket.seats.length + ' vé.');
      window.location.hash = ticketLink(ticket.id);
    } catch (error) {
      notify(error.message, true);
      if (error.status === 409) await refreshing();
    } finally {
      setPaying(false);
    }
  }

  const options = Object.entries(methods).map(([id, label]) => ({ id, label, icon: paymentIcons[id] }));
  const choice = options.find(({ id }) => id === method);
  return (
    <div className="page-width inside">
      <a className="text-link" href={'#/phim/' + movie.id + '#suat-chieu'}><ArrowLeft size={17} aria-hidden="true" /> Đổi suất chiếu</a>
      <div className="section-heading booking-heading">
        <h1>Chọn ghế</h1>
        <p>{movie.title} · {screening.time} · {dayLabel(screening.date)} · {screening.room}</p>
      </div>
      <div className="booking-grid">
        <form id="booking-form" className="booking-fields" onSubmit={submit}>
          <section className="panel seats-panel" aria-labelledby="seats-heading">
            <h2 id="seats-heading">Sơ đồ phòng chiếu</h2>
            {loadError ? <><p className="error" role="alert">{loadError}</p><button type="button" className="button button-soft" onClick={refreshing}>Tải lại sơ đồ</button></>
              : map ? <SeatMap map={map} selected={selected} onSelect={chooseSeat} /> : <p role="status">Đang tải sơ đồ ghế…</p>}
          </section>
          <section className="panel payment-panel">
            <PaymentSelector options={options} selected={choice} onChange={({ id }) => setMethod(id)}
              simulation={{ amount: screening.price * selected.length, walletBalance, cashNotice: 'Vé giữ ghế và chờ thu tiền tại quầy.', merchant: 'Rạp Mây', reference: requestId.toUpperCase() }}
              notice="Chỉ sử dụng dữ liệu thanh toán thử nghiệm." />
          </section>
        </form>
        <OrderSummary title="Tóm tắt vé"
          items={[{ id: movie.id, label: movie.title, value: screening.time + ' · ' + screening.room }]}
          breakdown={{
            lines: [
              { label: 'Giá mỗi vé', value: money.format(screening.price) },
              { label: 'Ghế', value: selected.length ? selected.join(', ') : 'Chưa chọn' },
            ],
            total: money.format(screening.price * selected.length), totalLabel: 'Tổng tiền',
          }}>
          <button type="submit" form="booking-form" className="button button-primary" disabled={!selected.length || paying || Boolean(loadError)}>
            {paying ? 'Đang xác nhận…' : 'Xác nhận đặt vé'} <ArrowRight size={18} aria-hidden="true" />
          </button>
        </OrderSummary>
      </div>
    </div>
  );
}

function TicketStatus({ ticket }) {
  return <StatusBadge status={ticket.status}>{ticket.status === 'cancelled' ? 'Đã hủy' : 'Đã xác nhận'}</StatusBadge>;
}

function Receipt({ ticket, onCancel, cancelling }) {
  const cancelled = ticket.status === 'cancelled';
  const canCancel = !cancelled && new Date(ticket.startsAt).getTime() > Date.now();
  const payment = ticket.paymentTransaction;
  const lines = [
    { label: 'Ghế', value: ticket.seats.join(', ') },
    { label: 'Phương thức', value: ticket.methodLabel },
  ];
  if (payment) {
    lines.push({ label: 'Mã giao dịch', value: payment.id }, { label: 'Thanh toán', value: paymentStatuses[payment.status] });
    if (payment.transferReference) lines.push({ label: 'Mã tham chiếu chuyển khoản', value: payment.transferReference });
    if (payment.balanceAfter !== undefined) lines.push({ label: 'Số dư ví sau giao dịch', value: money.format(payment.balanceAfter) });
  }
  return (
    <section className="panel receipt" aria-labelledby="receipt-title">
      <div className="receipt-heading">
        <div><TicketCheck size={23} aria-hidden="true" /><h2 id="receipt-title">Vé xem phim</h2></div>
        <TicketStatus ticket={ticket} />
      </div>
      <h3>{ticket.title}</h3>
      <dl className="receipt-details">
        <div><dt>Mã vé</dt><dd className="ticket-code">{ticket.id.match(/.{1,4}/g).join(' ')}</dd></div>
        <div><dt>Suất chiếu</dt><dd>{ticket.time} · {dayLabel(ticket.date)}</dd></div>
        <div><dt>Phòng chiếu</dt><dd>{ticket.room}</dd></div>
      </dl>
      <PriceBreakdown lines={lines} total={money.format(ticket.total)} totalLabel="Tổng tiền" />
      <p className="muted">{ticket.paymentResult}</p>
      {cancelled && <p className="muted">Ghế đã được mở lại cho người đặt khác.</p>}
      {!cancelled && <div className="actions receipt-actions">
        <button className="button button-soft" onClick={() => window.print()}><Printer size={17} aria-hidden="true" /> In vé</button>
        {canCancel && <button className="button button-outline cancel-button" onClick={() => onCancel(ticket)} disabled={cancelling}>{cancelling ? 'Đang hủy…' : 'Hủy vé'}</button>}
      </div>}
    </section>
  );
}

export function Tickets({ code, notify }) {
  const [tickets, setTickets] = useState(null);
  const [error, setError] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const load = useCallback(async () => {
    setError('');
    try {
      setTickets((await api('bookings')).bookings);
    } catch (failure) {
      setError(failure.message);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const active = tickets?.find((ticket) => ticket.id === code) || (!code ? tickets?.[0] : null);

  async function cancelTicket(ticket) {
    if (cancelling || !window.confirm('Hủy vé này và trả ghế về sơ đồ chọn ghế?')) return;
    setCancelling(true);
    try {
      const changed = await api('bookings/' + ticket.id + '/cancel', {});
      setTickets((items) => items.map((item) => item.id === changed.id ? changed : item));
      notify('Đã hủy vé ' + ticket.id + '.');
    } catch (failure) {
      notify(failure.message, true);
    } finally {
      setCancelling(false);
    }
  }

  return (
    <div className="page-width inside tickets">
      <div className="section-heading"><h1>Vé của tôi</h1><p>Lịch sử vé của tài khoản đang đăng nhập.</p></div>
      {error ? <><p className="error" role="alert">{error}</p><button className="button button-soft" onClick={load}>Tải lại vé</button></>
        : !tickets ? <p role="status">Đang tải vé…</p>
          : !tickets.length ? <EmptyState icon={Ticket} title="Bạn chưa có vé" description="Vé sẽ xuất hiện sau khi bạn xác nhận đặt chỗ." href="#/lich-chieu" action="Xem lịch chiếu" />
            : <div className="ticket-grid">
              <div className="ticket-list" aria-label="Danh sách vé">
                {tickets.map((ticket) => (
                  <a className="ticket-row panel" href={ticketLink(ticket.id)} key={ticket.id} aria-current={active?.id === ticket.id ? 'page' : undefined}>
                    <strong>{ticket.title}</strong><TicketStatus ticket={ticket} />
                    <span>{ticket.time} · {dayLabel(ticket.date)}</span><small>{ticket.seats.length} ghế</small>
                  </a>
                ))}
              </div>
              {active ? <Receipt ticket={active} onCancel={cancelTicket} cancelling={cancelling} />
                : <EmptyState icon={CalendarDays} title="Không tìm thấy mã vé" href="#/ve-cua-toi" action="Xem danh sách vé" />}
            </div>}
    </div>
  );
}
