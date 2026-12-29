import argparse
import json
import re
from http.cookies import CookieError, SimpleCookie
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
from uuid import uuid4

import accounts
import management
from cinema import CinemaError, book, cancel, collect_ticket_cash, history, initialize, public_catalog, seating, wallet_balance

DIST = Path(__file__).resolve().parent / 'dist'


def cookie_header(name, value, age):
    return f'{name}={value}; Path=/; Max-Age={age}; HttpOnly; SameSite=Lax'


def require_role(user, role):
    if not user:
        raise CinemaError(401, 'Vui lòng đăng nhập để tiếp tục.')
    if user['role'] != role:
        raise CinemaError(403, 'Tài khoản này không có quyền truy cập.')
    return user


class CinemaHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(DIST), **kwargs)

    def client(self):
        try:
            cookies = SimpleCookie(self.headers.get('Cookie', ''))
        except CookieError:
            cookies = {}
        browser = cookies.get('rap_may_visitor')
        session = cookies.get('rap_may_session')
        token = session.value if session and re.fullmatch(r'[A-Za-z0-9_-]{43}', session.value) else ''
        if browser and re.fullmatch(r'[0-9a-f]{32}', browser.value):
            return browser.value, token, []
        visitor = uuid4().hex
        return visitor, token, [cookie_header('rap_may_visitor', visitor, 31536000)]

    def json_response(self, status, payload, cookies=()):
        body = json.dumps(payload, ensure_ascii=False).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        for cookie in cookies:
            self.send_header('Set-Cookie', cookie)
        self.end_headers()
        self.wfile.write(body)

    def json_request(self):
        if self.headers.get_content_type() != 'application/json':
            raise CinemaError(415, 'Gửi dữ liệu dạng JSON.')
        try:
            size = int(self.headers.get('Content-Length', '0'))
            if not 0 < size <= 8192:
                raise CinemaError(400, 'Kích thước yêu cầu không hợp lệ.')
            data = json.loads(self.rfile.read(size))
        except (ValueError, UnicodeError) as error:
            raise CinemaError(400, 'JSON không hợp lệ.') from error
        if not isinstance(data, dict):
            raise CinemaError(400, 'Dữ liệu yêu cầu không hợp lệ.')
        return data

    def do_GET(self):
        path = urlsplit(self.path).path
        if not path.startswith('/api/'):
            return super().do_GET()
        _, token, cookies = self.client()
        seat_route = re.fullmatch(r'/api/screenings/([a-z0-9-]+)/seats', path)
        try:
            if path == '/api/catalog':
                result = public_catalog()
            elif path == '/api/session':
                result = {'user': accounts.current_account(token)}
            elif seat_route:
                result = seating(seat_route[1])
            elif path in ('/api/bookings', '/api/payment/wallet'):
                customer = require_role(accounts.current_account(token), 'customer')
                visitor = accounts.owner(customer)
                result = {'bookings': history(visitor)} if path == '/api/bookings' else {'balance': wallet_balance(visitor)}
            elif path == '/api/admin/overview':
                require_role(accounts.current_account(token), 'admin')
                result = management.overview()
            else:
                raise CinemaError(404, 'Không tìm thấy đường dẫn.')
            self.json_response(200, result, cookies)
        except CinemaError as error:
            self.json_response(error.status, {'error': str(error)}, cookies)

    def do_POST(self):
        path = urlsplit(self.path).path
        browser, token, cookies = self.client()
        origin = self.headers.get('Origin')
        try:
            if origin and urlsplit(origin).netloc != self.headers.get('Host'):
                raise CinemaError(403, 'Nguồn gửi yêu cầu không hợp lệ.')
            data = self.json_request()
            if path in ('/api/login', '/api/register'):
                register = path == '/api/register'
                account, next_token = (accounts.register if register else accounts.login)(data, browser, token)
                cookies.append(cookie_header('rap_may_session', next_token, accounts.SESSION_AGE))
                return self.json_response(201 if register else 200, {'user': account}, cookies)
            if path == '/api/logout':
                accounts.logout(token)
                cookies.append(cookie_header('rap_may_session', '', 0))
                return self.json_response(200, {'ok': True}, cookies)

            user = accounts.current_account(token)
            if path.startswith('/api/admin/'):
                require_role(user, 'admin')
                result = self.admin_action(path, data)
                return self.json_response(200, result, cookies)

            cancel_route = re.fullmatch(r'/api/bookings/([A-F0-9]{12})/cancel', path)
            if path == '/api/bookings' or cancel_route:
                visitor = accounts.owner(require_role(user, 'customer'))
                if cancel_route:
                    return self.json_response(200, cancel(visitor, cancel_route[1]), cookies)
                receipt, created = book(visitor, data.get('requestId'), data.get('screening'), data.get('seats'), data.get('method'),
                                        data.get('transferAmount'), data.get('testCard'), data.get('transferReference'))
                return self.json_response(201 if created else 200, receipt, cookies)
            raise CinemaError(404, 'Không tìm thấy đường dẫn.')
        except CinemaError as error:
            self.json_response(error.status, {'error': str(error)}, cookies)
        except ValueError:
            self.json_response(400, {'error': 'Yêu cầu không hợp lệ.'}, cookies)

    @staticmethod
    def admin_action(path, data):
        movies = re.fullmatch(r'/api/admin/movies(?:/([a-z0-9-]+))?', path)
        screenings = re.fullmatch(r'/api/admin/screenings(?:/([a-z0-9-]+))?', path)
        ticket = re.fullmatch(r'/api/admin/bookings/([A-F0-9]{12})/(cancel|collect-cash)', path)
        if movies:
            return {'movie': management.save_movie(data, movies[1])}
        if screenings:
            return {'screening': management.save_screening(data, screenings[1])}
        if ticket:
            return collect_ticket_cash(ticket[1]) if ticket[2] == 'collect-cash' else cancel(None, ticket[1])
        raise CinemaError(404, 'Không tìm thấy đường dẫn quản trị.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description='Trang đặt vé Rạp Mây')
    parser.add_argument('--port', type=int, default=8010)
    parser.add_argument('--demo', action='store_true', help='Khởi tạo tài khoản mẫu trên máy này')
    options = parser.parse_args()
    if not (DIST / 'index.html').is_file():
        parser.exit(1, 'Chạy npm run build trong thư mục Rạp Mây trước.\n')
    initialize()
    accounts.initialize_accounts(options.demo)
    with ThreadingHTTPServer(('127.0.0.1', options.port), CinemaHandler) as server:
        print(f'Rạp Mây đang chạy tại http://127.0.0.1:{options.port}/', flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
