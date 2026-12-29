import { useCallback, useEffect, useRef, useState } from 'react';
import { CalendarDays, Film, LayoutDashboard, Plus, Ticket, Users } from 'lucide-react';
import { normalizeSearch, StatusBadge } from '@cop-store/ui';
import { api, dayLabel, money, paymentStatuses } from './model';

const pages = [
  ['', 'Tổng quan', LayoutDashboard], ['phim', 'Phim', Film], ['suat-chieu', 'Suất chiếu', CalendarDays],
  ['ve', 'Vé đã đặt', Ticket], ['khach-hang', 'Khách hàng', Users],
];

function State({ active }) {
  return <StatusBadge status={active ? 'confirmed' : 'cancelled'}>{active ? 'Đang mở' : 'Đã ẩn'}</StatusBadge>;
}

function MovieForm({ movie, snapshot, save, busy, close }) {
  const editor = useRef(null);
  useEffect(() => { editor.current?.scrollIntoView({ block: 'start' }); }, []);
  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (await save('movies' + (movie ? '/' + movie.id : ''), {
      ...Object.fromEntries(form), minutes: Number(form.get('minutes')), active: form.has('active'),
    }, 'Đã lưu phim.')) close();
  }
  return (
    <form ref={editor} className="panel manage-form" onSubmit={submit}>
      <h2>{movie ? 'Chỉnh sửa phim' : 'Thêm phim'}</h2>
      <label>Tên phim<input name="title" defaultValue={movie?.title} required maxLength={100} /></label>
      <label>Thể loại<input name="genre" defaultValue={movie?.genre} required maxLength={36} /></label>
      <label>Thời lượng (phút)<input name="minutes" type="number" min={20} max={300} defaultValue={movie?.minutes || 100} required /></label>
      <label>Phân loại<select name="rating" defaultValue={movie?.rating || 'P'}>{snapshot.ratings.map((rating) => <option key={rating}>{rating}</option>)}</select></label>
      <label>Poster<select name="poster" defaultValue={movie?.poster || snapshot.posters[0]}>
        {snapshot.posters.map((poster) => <option value={poster} key={poster}>{snapshot.movies.find((item) => item.poster === poster)?.title || poster.split('/').at(-1)}</option>)}
      </select></label>
      <label className="full-field">Tóm tắt<textarea name="description" rows={4} defaultValue={movie?.description} required maxLength={1200} /></label>
      <label className="check-field"><input name="active" type="checkbox" defaultChecked={movie?.active ?? true} /> Hiển thị phim</label>
      <div className="actions full-field"><button className="button button-primary" disabled={busy}>Lưu phim</button><button className="button button-outline" type="button" onClick={close}>Đóng</button></div>
    </form>
  );
}

function Movies({ snapshot, save, busy }) {
  const [editor, setEditor] = useState(undefined);
  return (
    <section className="admin-section">
      <div className="admin-section-heading"><h2>Danh sách phim</h2><button className="button button-primary" onClick={() => setEditor(null)}><Plus size={17} aria-hidden="true" /> Thêm phim</button></div>
      {editor !== undefined && <MovieForm key={editor?.id || 'new'} movie={editor} snapshot={snapshot} save={save} busy={busy} close={() => setEditor(undefined)} />}
      <div className="admin-table-wrap panel"><table><thead><tr><th>Phim</th><th>Thể loại</th><th>Thời lượng</th><th>Trạng thái</th><th>Thao tác</th></tr></thead>
        <tbody>{snapshot.movies.map((movie) => <tr key={movie.id}>
          <th scope="row">{movie.title}</th><td>{movie.genre}</td><td>{movie.minutes} phút</td><td><State active={movie.active} /></td>
          <td><button className="button button-soft" onClick={() => setEditor(movie)}>Sửa</button></td>
        </tr>)}</tbody></table></div>
    </section>
  );
}

function ScreeningForm({ show, snapshot, save, busy, close }) {
  const editor = useRef(null);
  useEffect(() => { editor.current?.scrollIntoView({ block: 'start' }); }, []);
  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (await save('screenings' + (show ? '/' + show.id : ''), {
      ...Object.fromEntries(form), price: Number(form.get('price')), active: form.has('active'),
    }, 'Đã lưu suất chiếu.')) close();
  }
  return (
    <form ref={editor} className="panel manage-form" onSubmit={submit}>
      <h2>{show ? 'Chỉnh sửa suất chiếu' : 'Thêm suất chiếu'}</h2>
      <label>Phim<select name="movie" defaultValue={show?.movie} required>
        {snapshot.movies.map((movie) => <option key={movie.id} value={movie.id}>{movie.title}</option>)}
      </select></label>
      <label>Phòng chiếu<select name="room" defaultValue={show?.room}>{snapshot.rooms.map((room) => <option key={room}>{room}</option>)}</select></label>
      <label>Ngày giờ chiếu (giờ Việt Nam)<input name="startsAt" type="datetime-local" defaultValue={show?.startsAt.slice(0, 16)} required /></label>
      <label>Giá vé (₫)<input name="price" type="number" min={1000} max={1000000} step={1} defaultValue={show?.price ?? 85000} required /></label>
      <label className="check-field"><input name="active" type="checkbox" defaultChecked={show?.active ?? true} /> Mở bán vé</label>
      <div className="actions full-field"><button className="button button-primary" disabled={busy}>Lưu suất chiếu</button><button type="button" className="button button-outline" onClick={close}>Đóng</button></div>
    </form>
  );
}

function Screenings({ snapshot, save, busy }) {
  const [editor, setEditor] = useState(undefined);
  const [date, setDate] = useState('');
  const shows = snapshot.screenings.filter((show) => !date || show.date === date);
  return (
    <section className="admin-section">
      <div className="admin-section-heading"><h2>Lịch chiếu sắp tới</h2><button className="button button-primary" onClick={() => setEditor(null)}><Plus size={17} aria-hidden="true" /> Thêm suất</button></div>
      {editor !== undefined && <ScreeningForm key={editor?.id || 'new'} show={editor} snapshot={snapshot} save={save} busy={busy} close={() => setEditor(undefined)} />}
      <label className="admin-filter">Lọc theo ngày<input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label>
      {!shows.length ? <p className="muted">Không có suất chiếu nào.</p> : (
        <div className="admin-table-wrap panel"><table><thead><tr><th>Phim</th><th>Ngày giờ chiếu</th><th>Phòng</th><th>Giá</th><th>Ghế đã đặt</th><th>Trạng thái</th><th>Thao tác</th></tr></thead>
          <tbody>{shows.map((show) => <tr key={show.id}>
            <th scope="row">{show.title}</th><td>{dayLabel(show.date)} · {show.time}</td><td>{show.room}</td><td>{money.format(show.price)}</td><td>{show.sold}</td><td><State active={show.active} /></td>
            <td>{show.sold ? <small>Đã có vé</small> : <button className="button button-soft" onClick={() => setEditor(show)}>Sửa</button>}</td>
          </tr>)}</tbody></table></div>
      )}
    </section>
  );
}

function BookedTickets({ snapshot, save, busy }) {
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const tickets = snapshot.tickets.filter((ticket) => (!status || ticket.status === status)
    && normalizeSearch(ticket.id + ' ' + ticket.title + ' ' + ticket.customer).includes(normalizeSearch(query)));

  function collectCash(ticket) {
    if (window.confirm('Xác nhận đã thu ' + money.format(ticket.total) + ' tại quầy cho vé ' + ticket.id + '?')) {
      void save('bookings/' + ticket.id + '/collect-cash', {}, 'Đã xác nhận thu tiền mặt.');
    }
  }
  return (
    <section className="admin-section">
      <div className="admin-section-heading"><h2>Vé đã đặt</h2></div>
      <div className="actions admin-filters">
        <label className="admin-filter">Tìm vé<input type="search" value={query} placeholder="Mã vé, tên phim hoặc khách" onChange={(event) => setQuery(event.target.value)} /></label>
        <label className="admin-filter">Trạng thái<select value={status} onChange={(event) => setStatus(event.target.value)}>
          <option value="">Tất cả</option><option value="confirmed">Đã xác nhận</option><option value="cancelled">Đã hủy</option>
        </select></label>
      </div>
      {!tickets.length ? <p className="muted">Không có vé phù hợp.</p> : (
        <div className="admin-table-wrap panel"><table><thead><tr><th>Mã vé</th><th>Khách</th><th>Phim và suất</th><th>Ghế</th><th>Tổng tiền</th><th>Trạng thái</th><th>Thao tác</th></tr></thead>
          <tbody>{tickets.map((ticket) => <tr key={ticket.id}>
            <th scope="row">{ticket.id}</th><td>{ticket.customer}</td><td>{ticket.title}<small>{dayLabel(ticket.date)} · {ticket.time}</small></td>
            <td>{ticket.seats.join(', ')}</td><td>{money.format(ticket.total)}<small>{paymentStatuses[ticket.paymentTransaction?.status] || ticket.methodLabel}</small></td>
            <td><StatusBadge status={ticket.status}>{ticket.status === 'cancelled' ? 'Đã hủy' : 'Đã xác nhận'}</StatusBadge></td>
            <td><div className="actions">
              {ticket.status === 'confirmed' && ticket.paymentTransaction?.status === 'awaiting_cash' && <button className="button button-soft collect-cash" disabled={busy} onClick={() => collectCash(ticket)}>Xác nhận thu</button>}
              {ticket.status === 'confirmed' && new Date(ticket.startsAt).getTime() > Date.now() && <button className="button button-outline cancel-button" disabled={busy}
                onClick={() => { if (window.confirm('Hủy vé ' + ticket.id + ' và trả ghế về rạp?')) void save('bookings/' + ticket.id + '/cancel', {}, 'Đã hủy vé.'); }}>Hủy vé</button>}
            </div></td>
          </tr>)}</tbody></table></div>
      )}
    </section>
  );
}

function Customers({ snapshot }) {
  return (
    <section className="admin-section">
      <div className="admin-section-heading"><h2>Khách hàng</h2></div>
      {!snapshot.customers.length ? <p className="muted">Chưa có tài khoản khách hàng.</p> : (
        <div className="admin-table-wrap panel"><table><thead><tr><th>Họ tên</th><th>Tên đăng nhập</th><th>Lượt đặt vé</th></tr></thead>
          <tbody>{snapshot.customers.map((customer) => <tr key={customer.username}><th scope="row">{customer.name}</th><td>{customer.username}</td><td>{customer.tickets}</td></tr>)}</tbody>
        </table></div>
      )}
    </section>
  );
}

function Overview({ snapshot }) {
  const activeTickets = snapshot.tickets.filter((ticket) => ticket.status === 'confirmed');
  const paid = activeTickets.filter((ticket) => ticket.paymentTransaction?.status === 'paid');
  const visibleMovies = new Set(snapshot.movies.filter((movie) => movie.active).map((movie) => movie.id));
  const openShows = snapshot.screenings.filter((show) => show.active && visibleMovies.has(show.movie));
  const metrics = [
    ['Phim đang hiển thị', visibleMovies.size],
    ['Suất đang mở bán', openShows.length],
    ['Vé đã xác nhận', activeTickets.length],
    ['Đã thu mô phỏng', money.format(paid.reduce((sum, ticket) => sum + ticket.total, 0))],
  ];
  return <>
    <section className="admin-metrics" aria-label="Thống kê rạp">{metrics.map(([label, result]) => <div className="panel admin-metric" key={label}><span>{label}</span><strong>{result}</strong></div>)}</section>
    <div className="admin-overview-grid">
      <section className="panel">
        <div className="admin-section-heading"><h2>Suất sắp chiếu</h2><a className="text-link" href="#/quan-tri/suat-chieu">Mở lịch</a></div>
        {openShows.length ? <ul className="admin-activity">{openShows.slice(0, 5).map((show) => <li key={show.id}>
          <span><strong>{show.title}</strong><small>{dayLabel(show.date)} · {show.time} · {show.room}</small></span><span>{show.sold} ghế</span>
        </li>)}</ul> : <p className="muted">Chưa có suất mở bán.</p>}
      </section>
      <section className="panel">
        <div className="admin-section-heading"><h2>Vé gần đây</h2><a className="text-link" href="#/quan-tri/ve">Xem vé</a></div>
        {snapshot.tickets.length ? <ul className="admin-activity">{snapshot.tickets.slice(0, 5).map((ticket) => <li key={ticket.id}>
          <span><strong>{ticket.title}</strong><small>{ticket.customer} · {ticket.id}</small></span>
          <StatusBadge status={ticket.status}>{ticket.status === 'cancelled' ? 'Đã hủy' : 'Đã xác nhận'}</StatusBadge>
        </li>)}</ul> : <p className="muted">Chưa có vé đặt.</p>}
      </section>
    </div>
  </>;
}

export function Admin({ tab, notify, refreshCatalog }) {
  const [snapshot, setSnapshot] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    setError('');
    try { setSnapshot(await api('admin/overview')); }
    catch (failure) { setError(failure.message); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function save(path, data, message) {
    if (busy) return false;
    setBusy(true);
    try {
      await api('admin/' + path, data);
      await load();
      void refreshCatalog();
      notify(message);
      return true;
    } catch (failure) {
      notify(failure.message, true);
      return false;
    } finally {
      setBusy(false);
    }
  }

  let body = null;
  if (snapshot) {
    const props = { snapshot, save, busy };
    if (tab === 'phim') body = <Movies {...props} />;
    else if (tab === 'suat-chieu') body = <Screenings {...props} />;
    else if (tab === 've') body = <BookedTickets {...props} />;
    else if (tab === 'khach-hang') body = <Customers snapshot={snapshot} />;
    else body = <Overview snapshot={snapshot} />;
  }

  return (
    <div className="page-width inside cinema-admin">
      <div className="section-heading"><h1>Quản trị Rạp Mây</h1></div>
      <nav className="admin-tabs" aria-label="Điều hướng quản trị">
        {pages.map(([id, label, Icon]) => (
          <a className="button button-soft" href={'#/quan-tri' + (id ? '/' + id : '')} key={id} aria-current={(tab || '') === id ? 'page' : undefined}>
            <Icon size={17} aria-hidden="true" /> {label}
          </a>
        ))}
      </nav>
      {error ? <><p className="error" role="alert">{error}</p><button className="button button-outline" onClick={load}>Tải lại</button></>
        : snapshot ? body : <p role="status">Đang tải dữ liệu quản trị…</p>}
    </div>
  );
}
