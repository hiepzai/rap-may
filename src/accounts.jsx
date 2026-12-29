import { useEffect, useState } from 'react';
import { ArrowRight, Clapperboard, LogOut, ShieldCheck, Ticket, UserRound, Wallet } from 'lucide-react';
import { EmptyState } from '@cop-store/ui';
import { api, money } from './model';

export function loginLink(next, register = false) {
  const path = register ? '#/dang-ky' : '#/dang-nhap';
  return next ? path + '?' + new URLSearchParams({ tiep: next }) : path;
}

export function safeNext(value) {
  return /^#\/(?:dat-ve\/[a-z0-9-]+|ve-cua-toi(?:\/[A-F0-9]{12})?|tai-khoan)$/.test(value || '') ? value : '#/ve-cua-toi';
}

export function SignInRequired({ next }) {
  return <div className="page-width inside"><EmptyState icon={UserRound} title="Đăng nhập để tiếp tục" description="Vé và ví thử nghiệm được lưu theo tài khoản Rạp Mây." href={loginLink(next)} action="Đăng nhập khách hàng" /></div>;
}

export function AuthForm({ portal = 'customer', registering = false, next, onSession }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const isAdmin = portal === 'admin';
  const title = isAdmin ? 'Đăng nhập quản trị' : registering ? 'Tạo tài khoản' : 'Đăng nhập';
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    if (registering && form.get('password') !== form.get('confirmPassword')) {
      setError('Mật khẩu nhập lại chưa khớp.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const response = await api(registering ? 'register' : 'login', {
        portal, username: form.get('username'), password: form.get('password'), name: form.get('name'),
      });
      onSession(response.user, next);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="auth-wrap page-width inside">
      <div className="auth-cover">
        <img src="/films/rain.jpg" alt="" />
        <div><Clapperboard size={27} aria-hidden="true" /><strong>Rạp Mây</strong></div>
      </div>
      <form className="panel cinema-auth" onSubmit={submit}>
        <h1>{title}</h1>
        <p className="muted">{isAdmin ? 'Dành cho nhân viên quản lý rạp.' : 'Đặt vé và mở lại vé trên thiết bị khác.'}</p>
        {registering && <label>Họ tên<input name="name" required minLength={2} maxLength={90} autoComplete="name" /></label>}
        <label>Tên đăng nhập<input name="username" required maxLength={32} autoComplete="username" /></label>
        <label>Mật khẩu<input name="password" type="password" required minLength={registering ? 10 : 1}
          maxLength={128} autoComplete={registering ? 'new-password' : 'current-password'} /></label>
        {registering && <label>Nhập lại mật khẩu<input name="confirmPassword" type="password" required maxLength={128} autoComplete="new-password" /></label>}
        {error && <p className="error" role="alert">{error}</p>}
        <button className="button button-primary" disabled={busy}>{busy ? 'Đang xử lý…' : title} <ArrowRight size={17} aria-hidden="true" /></button>
        {isAdmin
          ? <a className="text-link" href="#/dang-nhap">Đăng nhập khách hàng</a>
          : <a className="text-link" href={loginLink(next, !registering)}>{registering ? 'Đã có tài khoản? Đăng nhập' : 'Chưa có tài khoản? Đăng ký'}</a>}
      </form>
    </section>
  );
}

export function AccountPage({ user, onLogout }) {
  const [balance, setBalance] = useState(null);
  useEffect(() => {
    if (user.role !== 'customer') return;
    let current = true;
    void api('payment/wallet').then(({ balance }) => { if (current) setBalance(balance); }).catch(() => {});
    return () => { current = false; };
  }, [user]);
  return (
    <div className="page-width inside account-page">
      <div className="section-heading"><h1>Tài khoản</h1></div>
      <section className="panel account-card">
        <div className="account-identity"><UserRound size={27} aria-hidden="true" /><div><h2>{user.name}</h2><p className="muted">@{user.username} · {user.role === 'admin' ? 'Quản trị viên' : 'Khách hàng'}</p></div></div>
        {balance !== null && <p className="account-balance"><Wallet size={19} aria-hidden="true" /> Số dư ví thử nghiệm <strong>{money.format(balance)}</strong></p>}
        <div className="actions">
          {user.role === 'admin'
            ? <a className="button button-primary" href="#/quan-tri"><ShieldCheck size={18} aria-hidden="true" /> Quản trị</a>
            : <a className="button button-primary" href="#/ve-cua-toi"><Ticket size={18} aria-hidden="true" /> Vé của tôi</a>}
          <button className="button button-outline" onClick={onLogout}><LogOut size={17} aria-hidden="true" /> Đăng xuất</button>
        </div>
      </section>
    </div>
  );
}
