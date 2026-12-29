import { useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Clapperboard, Film, Menu, ShieldCheck, Ticket, UserRound } from 'lucide-react';
import { EmptyState, HeaderBar, NavMenu, Notification, SearchBar, SkipLink } from '@cop-store/ui';
import '@cop-store/ui/styles.css';
import './styles.css';
import { AccountPage, AuthForm, SignInRequired, safeNext } from './accounts';
import { Admin } from './admin';
import { FilmDetail, FilmGrid, Home, MissingPage, Showtimes } from './films';
import { Booking, Tickets } from './tickets';
import { api, movieLink } from './model';

const nav = [
  ['#/phim', 'Phim'], ['#/lich-chieu', 'Lịch chiếu'], ['#/ve-cua-toi', 'Vé của tôi'],
];

function SiteHeader({ path, search, movies, user, onLogout }) {
  const suggestions = movies.map((movie) => ({
    id: movie.id, title: movie.title, keywords: movie.genre, detail: movie.genre + ' · ' + movie.minutes + ' phút',
    href: movieLink(movie.id), image: movie.poster,
  }));
  const links = nav.map(([href, label]) => (
    <a key={href} href={href} aria-current={path.startsWith(href.slice(1)) ? 'page' : undefined}>{label}</a>
  ));
  const query = path === '/phim' ? new URLSearchParams(search).get('q') || '' : '';
  const accountLinks = user ? (
    <><a href="#/tai-khoan">Tài khoản</a>{user.role === 'admin' && <a href="#/quan-tri">Quản trị</a>}
      <button type="button" onClick={onLogout}>Đăng xuất</button></>
  ) : <><a href="#/dang-nhap">Đăng nhập</a><a href="#/dang-ky">Đăng ký</a><a href="#/quan-tri">Quản trị</a></>;
  return (
    <HeaderBar className="cinema-top" contentClassName="page-width cinema-header">
      <a className="wordmark" href="#/" aria-label="Rạp Mây, trang chủ"><Clapperboard size={24} aria-hidden="true" /> RẠP<span>MÂY</span></a>
      <nav className="desktop-nav" aria-label="Điều hướng chính">{links}</nav>
      <SearchBar key={path + ':' + query} initialValue={query} items={suggestions} label="Tìm phim" suggestionsLabel="Phim gợi ý" onSearch={(value) => {
        window.location.hash = value ? '#/phim?' + new URLSearchParams({ q: value }) : '#/phim';
      }} />
      <NavMenu className="cinema-account-menu" label={<><UserRound size={19} aria-hidden="true" /><span>{user?.username || 'Tài khoản'}</span></>}>{accountLinks}</NavMenu>
      <NavMenu className="mobile-menu" label={<><Menu size={20} aria-hidden="true" /><span className="sr-only">Điều hướng</span></>}>
        {links}
        {accountLinks}
      </NavMenu>
    </HeaderBar>
  );
}

function App() {
  const [hash, setHash] = useState(window.location.hash);
  const [catalog, setCatalog] = useState(null);
  const [user, setUser] = useState(undefined);
  const [failure, setFailure] = useState('');
  const [notice, setNotice] = useState(null);
  const notify = useCallback((message, error = false) => setNotice({ message, error }), []);
  const dismiss = useCallback(() => setNotice(null), []);
  const load = useCallback(async () => {
    setFailure('');
    try {
      setCatalog(await api('catalog'));
    } catch {
      setFailure('Chưa tải được danh sách phim. Kiểm tra máy chủ Rạp Mây và thử lại.');
    }
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    void api('session').then((session) => setUser(session.user)).catch(() => setUser(null));
  }, []);
  useEffect(() => {
    const change = () => setHash(window.location.hash);
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange', change);
  }, []);

  const [location, anchor] = (hash.slice(1) || '/').split('#');
  const [path, search] = location.split('?');
  const [, screen, id] = path.split('/');
  const next = safeNext(new URLSearchParams(search).get('tiep'));
  useEffect(() => {
    if (anchor) document.getElementById(anchor)?.scrollIntoView();
    else window.scrollTo(0, 0);
  }, [anchor, catalog, path, search]);

  function onSession(account, destination) {
    dismiss();
    setUser(account);
    window.location.hash = destination;
  }

  async function logout() {
    try {
      await api('logout', {});
      onSession(null, '#/');
      notify('Đã đăng xuất.');
    } catch (failure) {
      notify(failure.message, true);
    }
  }

  function accountRequired() {
    if (user === undefined) return <div className="page-width inside"><p role="status">Đang kiểm tra đăng nhập…</p></div>;
    if (user?.role === 'admin') return <div className="page-width inside"><EmptyState icon={ShieldCheck} title="Khu vực khách hàng" href="#/quan-tri" action="Về quản trị" /></div>;
    return <SignInRequired next={'#' + path} />;
  }

  function page() {
    if (screen === 'quan-tri') {
      if (user === undefined) return accountRequired();
      if (!user) return <AuthForm key="admin" portal="admin" next="#/quan-tri" onSession={onSession} />;
      if (user.role !== 'admin') return <section className="page-width inside"><div className="panel account-card">
        <h1>Khu vực dành cho quản trị viên</h1><p className="muted">Đăng xuất khỏi tài khoản khách để đổi vai trò.</p>
        <button className="button button-outline" onClick={logout}>Đăng xuất</button>
      </div></section>;
      return <Admin tab={id} notify={notify} refreshCatalog={load} />;
    }
    if (screen === 'dang-nhap' || screen === 'dang-ky') {
      if (user === undefined) return accountRequired();
      return user ? <AccountPage user={user} onLogout={logout} /> : <AuthForm key={screen} registering={screen === 'dang-ky'} next={next} onSession={onSession} />;
    }
    if (screen === 'tai-khoan') return user ? <AccountPage user={user} onLogout={logout} /> : accountRequired();
    if ((screen === 'dat-ve' || screen === 've-cua-toi') && user?.role !== 'customer') return accountRequired();
    if (screen === 've-cua-toi') return <Tickets code={id} notify={notify} />;
    if (failure) return <div className="page-width inside"><p className="error" role="alert">{failure}</p><button className="button button-soft" onClick={load}>Thử lại</button></div>;
    if (!catalog) return <div className="page-width inside"><p role="status">Đang tải phim và lịch chiếu…</p></div>;
    const { movies, screenings, methods } = catalog;
    if (!screen) return movies.length ? <Home movies={movies} screenings={screenings} /> : <FilmGrid movies={movies} />;
    if (screen === 'phim') {
      if (!id) return <FilmGrid key={search} movies={movies} query={new URLSearchParams(search).get('q') || ''} />;
      const movie = movies.find((item) => item.id === id);
      return movie ? <FilmDetail key={id} movie={movie} screenings={screenings} /> : <MissingPage />;
    }
    if (screen === 'lich-chieu') return <Showtimes movies={movies} screenings={screenings} />;
    if (screen === 'dat-ve') {
      const screening = screenings.find((item) => item.id === id);
      const movie = movies.find((item) => item.id === screening?.movie);
      return movie ? <Booking key={id} movie={movie} screening={screening} methods={methods} notify={notify} />
        : <div className="page-width inside"><EmptyState icon={Ticket} title="Suất chiếu không còn mở bán" href="#/lich-chieu" action="Chọn suất khác" /></div>;
    }
    return <MissingPage />;
  }

  return (
    <>
      <SkipLink />
      <SiteHeader path={path} search={search} movies={catalog?.movies || []} user={user} onLogout={logout} />
      <main id="main-content" tabIndex={-1}>{page()}</main>
      <footer className="site-footer">
        <div className="page-width footer-inner">
          <a className="wordmark" href="#/"><Film size={22} aria-hidden="true" /> RẠP<span>MÂY</span></a>
          <nav aria-label="Liên kết cuối trang">{nav.map(([href, label]) => <a key={href} href={href}>{label}</a>)}<a href="#/quan-tri">Quản trị</a></nav>
          <small>Đặt vé và thanh toán mô phỏng.</small>
        </div>
      </footer>
      <Notification notice={notice} onClose={dismiss} />
    </>
  );
}

createRoot(document.getElementById('root')).render(<App />);
