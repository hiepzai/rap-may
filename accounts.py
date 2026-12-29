import hashlib
import hmac
import os
import re
import secrets
import time
from contextlib import closing
from uuid import uuid4

from cinema import DATA, DEMO_WALLET_CREDIT, CinemaError, balance_for, connect, save_wallet_balance

SESSION_AGE = 7 * 24 * 60 * 60


def password_hash(password, salt=None):
    salt = salt or secrets.token_bytes(16)
    key = hashlib.scrypt(password.encode(), salt=salt, n=2**15, r=8, p=1, maxmem=64 * 1024 * 1024)
    return salt.hex() + ':' + key.hex()


def token_digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def owner(account):
    return 'account-' + account['id']


def public_account(row):
    return {key: row[key] for key in ('id', 'username', 'name', 'role')}


def initialize_accounts(demo):
    with closing(connect()) as db:
        db.executescript('''
            CREATE TABLE IF NOT EXISTS accounts (
                id TEXT PRIMARY KEY,
                username TEXT UNIQUE NOT NULL,
                name TEXT NOT NULL,
                password TEXT NOT NULL,
                role TEXT NOT NULL CHECK (role IN ('admin', 'customer'))
            );
            CREATE TABLE IF NOT EXISTS sessions (
                token_hash TEXT PRIMARY KEY,
                account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
                expires_at INTEGER NOT NULL
            );
        ''')
        with db:
            db.execute('BEGIN IMMEDIATE')
            if not db.execute("SELECT 1 FROM accounts WHERE role = 'admin'").fetchone():
                password = '12345678' if demo else secrets.token_urlsafe(18)
                db.execute('INSERT INTO accounts VALUES (?, ?, ?, ?, ?)',
                           (uuid4().hex, 'admin', 'Quản trị viên', password_hash(password), 'admin'))
                if not demo:
                    path = DATA / 'admin-access.txt'
                    with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), 'w', encoding='utf-8') as file:
                        file.write('Tên đăng nhập: admin\nMật khẩu: ' + password + '\n')
            if demo and not db.execute('SELECT 1 FROM accounts WHERE username = ?', ('user',)).fetchone():
                db.execute('INSERT INTO accounts VALUES (?, ?, ?, ?, ?)',
                           (uuid4().hex, 'user', 'Khách hàng mẫu', password_hash('12345678'), 'customer'))


def current_account(token):
    if not token:
        return None
    with closing(connect()) as db:
        account = db.execute('''SELECT accounts.* FROM accounts JOIN sessions ON sessions.account_id = accounts.id
            WHERE sessions.token_hash = ? AND expires_at > ?''', (token_digest(token), int(time.time()))).fetchone()
        return public_account(account) if account else None


def attach_guest_bookings(db, browser, account):
    principal = owner(account)
    bookings = db.execute('SELECT code, request_id FROM bookings WHERE visitor = ?', (browser,)).fetchall()
    for booking in bookings:
        request_id = booking['request_id']
        if db.execute('SELECT 1 FROM bookings WHERE visitor = ? AND request_id = ?', (principal, request_id)).fetchone():
            request_id = uuid4().hex
        db.execute('UPDATE bookings SET visitor = ?, request_id = ? WHERE code = ?', (principal, request_id, booking['code']))
    former_balance = db.execute('SELECT balance FROM payment_wallets WHERE visitor = ?', (browser,)).fetchone()
    if former_balance:
        updated = max(0, min(DEMO_WALLET_CREDIT, balance_for(db, principal) + former_balance['balance'] - DEMO_WALLET_CREDIT))
        save_wallet_balance(db, principal, {'balanceAfter': updated})
        db.execute('DELETE FROM payment_wallets WHERE visitor = ?', (browser,))


def start_session(db, account, browser, previous_token):
    if account['role'] == 'customer':
        attach_guest_bookings(db, browser, account)
    now = int(time.time())
    db.execute('DELETE FROM sessions WHERE token_hash = ? OR expires_at <= ?', (token_digest(previous_token), now))
    token = secrets.token_urlsafe(32)
    db.execute('INSERT INTO sessions VALUES (?, ?, ?)', (token_digest(token), account['id'], now + SESSION_AGE))
    return public_account(account), token


def register(data, browser, token):
    username = data.get('username')
    name = data.get('name')
    password = data.get('password')
    if not isinstance(username, str) or not re.fullmatch(r'[a-z0-9_.-]{3,32}', username.strip().lower()):
        raise CinemaError(400, 'Tên đăng nhập cần từ 3 đến 32 ký tự chữ không dấu, số, dấu chấm, gạch dưới hoặc gạch nối.')
    if not isinstance(name, str) or not 2 <= len(name.strip()) <= 90:
        raise CinemaError(400, 'Nhập họ tên từ 2 đến 90 ký tự.')
    if not isinstance(password, str) or not 10 <= len(password) <= 128:
        raise CinemaError(400, 'Mật khẩu cần từ 10 đến 128 ký tự.')
    username = username.strip().lower()
    prepared = password_hash(password)
    with closing(connect()) as db, db:
        db.execute('BEGIN IMMEDIATE')
        if db.execute('SELECT 1 FROM accounts WHERE username = ?', (username,)).fetchone():
            raise CinemaError(409, 'Tên đăng nhập đã được sử dụng.')
        account = {'id': uuid4().hex, 'username': username, 'name': name.strip(), 'role': 'customer'}
        db.execute('INSERT INTO accounts VALUES (?, ?, ?, ?, ?)',
                   (account['id'], username, account['name'], prepared, 'customer'))
        return start_session(db, account, browser, token)


def login(data, browser, token):
    username = data.get('username')
    password = data.get('password')
    portal = data.get('portal', 'customer')
    if not isinstance(username, str) or not 1 <= len(username.strip()) <= 32 or not isinstance(password, str) or not 1 <= len(password) <= 128:
        raise CinemaError(400, 'Nhập tên đăng nhập và mật khẩu hợp lệ.')
    if portal not in ('admin', 'customer'):
        raise CinemaError(400, 'Khu vực đăng nhập không hợp lệ.')
    with closing(connect()) as db:
        account = db.execute('SELECT * FROM accounts WHERE username = ?', (username.strip().lower(),)).fetchone()
        stored = account['password'] if account else '0' * 32 + ':' + '0' * 64
        salt = bytes.fromhex(stored.split(':', 1)[0])
        matches = hmac.compare_digest(password_hash(password, salt), stored)
        if not account or not matches or account['role'] != portal:
            raise CinemaError(401, 'Thông tin đăng nhập không đúng cho khu vực này.')
        with db:
            db.execute('BEGIN IMMEDIATE')
            return start_session(db, account, browser, token)


def logout(token):
    if token:
        with closing(connect()) as db, db:
            db.execute('DELETE FROM sessions WHERE token_hash = ?', (token_digest(token),))
