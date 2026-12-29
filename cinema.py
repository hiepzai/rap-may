import json
import os
import sqlite3
from contextlib import closing
from datetime import datetime, time, timedelta, timezone
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen
from uuid import uuid4

VIETNAM = timezone(timedelta(hours=7))
DATA = Path(os.environ.get('RAP_MAY_DATA_DIR', Path(__file__).resolve().parent / '.rap-may'))
PAYMENT_URL = os.environ.get('PAYMENT_API_URL', 'http://127.0.0.1:8787/payments')
DEMO_WALLET_CREDIT = 500_000
MOVIES = {
    'moon': {
        'title': 'Phía sau mặt trăng', 'genre': 'Viễn tưởng', 'minutes': 112, 'rating': 'T13',
        'poster': '/films/moon-poster.jpg', 'image': '/films/moon-hero.jpg',
        'description': 'Một phi hành gia nhận được tín hiệu cầu cứu từ phía tối của mặt trăng. Khi rời trạm để tìm nguồn phát, cô phát hiện chuyến trở về của mình phụ thuộc vào một người vốn được cho là đã mất tích.',
    },
    'cloud': {
        'title': 'Chuyến tàu qua mây', 'genre': 'Phiêu lưu', 'minutes': 98, 'rating': 'P',
        'poster': '/films/cloud.jpg',
        'description': 'Hai anh em mua nhầm vé lên một chuyến tàu chạy qua những thành phố trên mây. Trước khi trời sáng, họ phải tìm lại chiếc la bàn dẫn đường về nhà.',
    },
    'summer': {
        'title': 'Một mùa hạ khác', 'genre': 'Tâm lý', 'minutes': 105, 'rating': 'T13',
        'poster': '/films/summer.jpg',
        'description': 'Trở về thị trấn ven biển sau nhiều năm, An gặp lại người bạn từng hứa sẽ cùng mình đạp xe hết con đường ven biển. Họ dành một ngày để thực hiện lời hứa và nói chuyện về những năm đã qua.',
    },
    'rain': {
        'title': 'Thành phố sau mưa', 'genre': 'Bí ẩn', 'minutes': 116, 'rating': 'T16',
        'poster': '/films/rain.jpg',
        'description': 'Một bức ảnh chụp trong cơn mưa dẫn nữ phóng viên Linh trở lại con hẻm nơi cô từng sống. Khi những chi tiết trong ảnh bắt đầu lặp lại ngoài đời, cô lần theo người đã gửi nó.',
    },
}
TIMETABLE = {
    'moon': ('Phòng 1', 85000, ('10:30', '15:00', '19:30')),
    'cloud': ('Phòng 2', 95000, ('11:00', '15:45', '20:15')),
    'summer': ('Phòng 3', 95000, ('12:30', '17:00', '21:30')),
    'rain': ('Phòng 4', 105000, ('11:30', '16:30', '20:45')),
}
METHODS = {'bank': 'Chuyển khoản', 'card': 'Visa hoặc Mastercard', 'wallet': 'Ví điện tử', 'cash': 'Tiền mặt'}
ROWS = {row: [f'{row}{number}' for number in range(1, 11)] for row in 'ABCDEF'}
SEATS = {seat for row in ROWS.values() for seat in row}
PREBOOKED = ({'B4', 'C5', 'C6', 'D8'}, {'A2', 'C3', 'D5', 'D6', 'E9'}, {'B7', 'B8', 'C6', 'D2'})


class CinemaError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


def sample_schedule():
    today = datetime.now(VIETNAM)
    shows = {}
    for offset in range(7):
        day = today.date() + timedelta(days=offset)
        for movie, (room, price, times) in TIMETABLE.items():
            for clock in times:
                starts = datetime.combine(day, time.fromisoformat(clock), VIETNAM)
                if starts <= today:
                    continue
                show_id = f'{movie}-{day:%Y%m%d}-{starts:%H%M}'
                shows[show_id] = {
                    'id': show_id, 'movie': movie, 'date': day.isoformat(), 'time': clock,
                    'room': room, 'price': price, 'startsAt': starts.isoformat(),
                }
    return shows


def movie_view(row):
    movie = dict(row)
    movie['active'] = bool(movie['active'])
    return movie


def screening_view(row):
    start = datetime.fromisoformat(row['starts_at'])
    return {
        'id': row['id'], 'movie': row['movie'], 'date': start.date().isoformat(), 'time': start.strftime('%H:%M'),
        'room': row['room'], 'price': row['price'], 'startsAt': row['starts_at'], 'active': bool(row['active']),
    }


def public_catalog():
    with closing(connect()) as db:
        movies = [movie_view(row) for row in db.execute('SELECT * FROM movies WHERE active = 1 ORDER BY rowid')]
        shows = db.execute('''SELECT screenings.* FROM screenings JOIN movies ON movies.id = screenings.movie
            WHERE screenings.active = 1 AND movies.active = 1 AND starts_at > ? ORDER BY starts_at''', (datetime.now(VIETNAM).isoformat(),))
        return {'movies': movies, 'screenings': [screening_view(row) for row in shows], 'methods': METHODS}


def available_show(db, screening):
    return db.execute('''SELECT screenings.*, movies.title FROM screenings JOIN movies ON movies.id = screenings.movie
        WHERE screenings.id = ? AND screenings.active = 1 AND movies.active = 1 AND starts_at > ?''',
        (screening, datetime.now(VIETNAM).isoformat())).fetchone()


def connect():
    db = sqlite3.connect(DATA / 'cinema.sqlite', timeout=8)
    db.row_factory = sqlite3.Row
    db.execute('PRAGMA foreign_keys = ON')
    return db


def initialize():
    DATA.mkdir(mode=0o700, parents=True, exist_ok=True)
    with closing(connect()) as db:
        db.executescript('''
            PRAGMA journal_mode = WAL;
            CREATE TABLE IF NOT EXISTS cinema_settings (key TEXT PRIMARY KEY);
            CREATE TABLE IF NOT EXISTS movies (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                genre TEXT NOT NULL,
                minutes INTEGER NOT NULL,
                rating TEXT NOT NULL,
                poster TEXT NOT NULL,
                image TEXT,
                description TEXT NOT NULL,
                active INTEGER NOT NULL DEFAULT 1
            );
            CREATE TABLE IF NOT EXISTS screenings (
                id TEXT PRIMARY KEY,
                movie TEXT NOT NULL REFERENCES movies(id),
                room TEXT NOT NULL,
                price INTEGER NOT NULL,
                starts_at TEXT NOT NULL,
                ends_at TEXT NOT NULL,
                active INTEGER NOT NULL DEFAULT 1
            );
            CREATE INDEX IF NOT EXISTS screening_room ON screenings(room, starts_at);
            CREATE TABLE IF NOT EXISTS bookings (
                code TEXT PRIMARY KEY,
                visitor TEXT NOT NULL,
                request_id TEXT NOT NULL,
                screening TEXT NOT NULL,
                method TEXT NOT NULL,
                snapshot TEXT NOT NULL,
                created_at TEXT NOT NULL,
                cancelled_at TEXT,
                UNIQUE (visitor, request_id)
            );
            CREATE INDEX IF NOT EXISTS booking_history ON bookings (visitor, created_at DESC);
            CREATE TABLE IF NOT EXISTS payment_wallets (
                visitor TEXT PRIMARY KEY,
                balance INTEGER NOT NULL CHECK (balance >= 0)
            );
            CREATE TABLE IF NOT EXISTS reserved_seats (
                screening TEXT NOT NULL,
                seat TEXT NOT NULL,
                booking TEXT NOT NULL REFERENCES bookings(code),
                PRIMARY KEY (screening, seat)
            );
        ''')
        with db:
            db.execute('BEGIN IMMEDIATE')
            if db.execute("INSERT OR IGNORE INTO cinema_settings VALUES ('sample-catalog')").rowcount:
                for key, movie in MOVIES.items():
                    db.execute('INSERT INTO movies (id, title, genre, minutes, rating, poster, image, description) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
                               (key, movie['title'], movie['genre'], movie['minutes'], movie['rating'], movie['poster'], movie.get('image'), movie['description']))
                for show in sample_schedule().values():
                    end = datetime.fromisoformat(show['startsAt']) + timedelta(minutes=MOVIES[show['movie']]['minutes'] + 15)
                    db.execute('INSERT INTO screenings (id, movie, room, price, starts_at, ends_at) VALUES (?, ?, ?, ?, ?, ?)',
                               (show['id'], show['movie'], show['room'], show['price'], show['startsAt'], end.isoformat()))


def taken_seats(db, screening):
    sold = db.execute('SELECT seat FROM reserved_seats WHERE screening = ?', (screening,))
    prebooked = PREBOOKED[sum(map(ord, screening)) % len(PREBOOKED)]
    return prebooked | {row['seat'] for row in sold}


def seating(screening):
    with closing(connect()) as db:
        if not available_show(db, screening):
            raise CinemaError(404, 'Suất chiếu này đã bắt đầu hoặc không còn mở bán.')
        return {'rows': ROWS, 'unavailable': sorted(taken_seats(db, screening))}


def receipt_from_row(row):
    snapshot = json.loads(row['snapshot'])
    snapshot.pop('_paymentEvidence', None)
    return {
        **snapshot, 'id': row['code'], 'bookedAt': row['created_at'],
        'status': 'cancelled' if row['cancelled_at'] else 'confirmed',
    }


def history(visitor):
    with closing(connect()) as db:
        rows = db.execute('SELECT * FROM bookings WHERE visitor = ? ORDER BY created_at DESC', (visitor,))
        return [receipt_from_row(row) for row in rows]


def balance_for(db, visitor):
    row = db.execute('SELECT balance FROM payment_wallets WHERE visitor = ?', (visitor,)).fetchone()
    return row['balance'] if row else DEMO_WALLET_CREDIT


def wallet_balance(visitor):
    with closing(connect()) as db:
        return balance_for(db, visitor)


def save_wallet_balance(db, visitor, payment):
    if 'balanceAfter' in payment:
        db.execute('INSERT INTO payment_wallets VALUES (?, ?) ON CONFLICT(visitor) DO UPDATE SET balance = excluded.balance',
                   (visitor, payment['balanceAfter']))


def provider_request(payload, operation=''):
    request = Request(
        PAYMENT_URL.rstrip('/') + operation,
        data=json.dumps(payload).encode('utf-8'),
        headers={'Content-Type': 'application/json'},
        method='POST',
    )
    try:
        with urlopen(request, timeout=4) as response:
            payment = json.load(response)['transaction']
        if not isinstance(payment['id'], str) or not isinstance(payment['message'], str):
            raise ValueError('Unexpected payment response')
        return payment
    except HTTPError as error:
        if error.code == 402:
            with error:
                message = json.load(error).get('error', 'Thanh toán thử nghiệm bị từ chối.')
            raise CinemaError(402, message) from error
        raise CinemaError(502, 'Dịch vụ thanh toán chưa phản hồi. Bạn có thể thử lại.') from error
    except (URLError, OSError, ValueError, KeyError, TypeError) as error:
        raise CinemaError(502, 'Dịch vụ thanh toán chưa phản hồi. Bạn có thể thử lại.') from error


def book(visitor, request_id, screening, seats, method, transfer_amount=None, test_card=None, transfer_reference=None):
    if not isinstance(request_id, str) or not 16 <= len(request_id) <= 64:
        raise CinemaError(400, 'Yêu cầu đặt vé không hợp lệ.')
    if not isinstance(screening, str) or not isinstance(method, str) or method not in METHODS:
        raise CinemaError(400, 'Chọn suất chiếu và phương thức thanh toán.')
    if not isinstance(seats, list) or not 1 <= len(seats) <= 6 or any(not isinstance(seat, str) or seat not in SEATS for seat in seats):
        raise CinemaError(400, 'Chọn từ 1 đến 6 ghế hợp lệ.')
    if len(set(seats)) != len(seats):
        raise CinemaError(400, 'Mỗi ghế chỉ được chọn một lần.')
    seats = sorted(seats, key=lambda seat: (seat[0], int(seat[1:])))
    evidence = {}
    if method == 'bank' and transfer_amount is not None:
        if type(transfer_amount) is not int or not 0 <= transfer_amount <= 9_007_199_254_740_991:
            raise CinemaError(400, 'Số tiền chuyển thử nghiệm không hợp lệ.')
        evidence['transferAmount'] = transfer_amount
    if method == 'bank' and transfer_reference is not None:
        if not isinstance(transfer_reference, str) or not 0 < len(transfer_reference.strip()) <= 64:
            raise CinemaError(400, 'Mã tham chiếu chuyển khoản không hợp lệ.')
        evidence['transferReference'] = transfer_reference.strip()
    if method == 'card' and test_card is not None:
        if test_card not in ('approved', 'declined'):
            raise CinemaError(400, 'Chọn thẻ thử nghiệm hợp lệ.')
        evidence['testCard'] = test_card

    with closing(connect()) as db, db:
        db.execute('BEGIN IMMEDIATE')
        previous = db.execute('SELECT * FROM bookings WHERE visitor = ? AND request_id = ?', (visitor, request_id)).fetchone()
        if previous:
            receipt = receipt_from_row(previous)
            original_evidence = json.loads(previous['snapshot']).get('_paymentEvidence', {})
            if previous['screening'] != screening or previous['method'] != method or receipt['seats'] != seats or original_evidence != evidence:
                raise CinemaError(409, 'Lượt đặt vé đã thay đổi. Hãy xác nhận lại.')
            return receipt, False

        show_row = available_show(db, screening)
        if not show_row:
            raise CinemaError(409, 'Suất chiếu đã bắt đầu hoặc không còn mở bán.')
        show = screening_view(show_row)
        if taken_seats(db, screening).intersection(seats):
            raise CinemaError(409, 'Một số ghế vừa được đặt. Vui lòng chọn lại ghế.')

        total = show['price'] * len(seats)
        payment = provider_request({'method': method, 'amount': total, 'requestId': request_id, 'walletBalance': balance_for(db, visitor), **evidence})
        if payment.get('method') != method or payment.get('amount') != total or payment.get('status') not in ('paid', 'awaiting_cash'):
            raise CinemaError(502, 'Dịch vụ trả về giao dịch không khớp.')
        save_wallet_balance(db, visitor, payment)
        snapshot = {
            **show, 'title': show_row['title'], 'seats': seats,
            'total': total, 'methodLabel': METHODS[method], 'paymentResult': payment['message'], 'paymentTransaction': payment,
        }
        code = uuid4().hex[:12].upper()
        created_at = datetime.now(VIETNAM).isoformat()
        db.execute('INSERT INTO bookings (code, visitor, request_id, screening, method, snapshot, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
                   (code, visitor, request_id, screening, method, json.dumps({**snapshot, '_paymentEvidence': evidence}), created_at))
        db.executemany('INSERT INTO reserved_seats (screening, seat, booking) VALUES (?, ?, ?)',
                       ((screening, seat, code) for seat in seats))
        return {**snapshot, 'id': code, 'status': 'confirmed', 'bookedAt': created_at}, True


def collect_ticket_cash(code):
    with closing(connect()) as db, db:
        db.execute('BEGIN IMMEDIATE')
        row = db.execute('SELECT * FROM bookings WHERE code = ?', (code,)).fetchone()
        if not row:
            raise CinemaError(404, 'Không tìm thấy vé.')
        snapshot = json.loads(row['snapshot'])
        previous = snapshot.get('paymentTransaction')
        if row['cancelled_at'] or not previous or previous['method'] != 'cash' or previous['status'] not in ('awaiting_cash', 'paid'):
            raise CinemaError(409, 'Vé này không thể xác nhận thu tiền mặt.')
        if previous['status'] == 'paid':
            return receipt_from_row(row)

        payment = provider_request({'transaction': previous}, '/collect-cash')
        if payment.get('id') != previous['id'] or payment.get('method') != 'cash' or payment.get('amount') != previous['amount'] or payment.get('status') != 'paid':
            raise CinemaError(502, 'Dịch vụ trả về giao dịch thu tiền không khớp.')
        snapshot.update(paymentTransaction=payment, paymentResult=payment['message'])
        db.execute('UPDATE bookings SET snapshot = ? WHERE code = ?', (json.dumps(snapshot), code))
        return receipt_from_row(db.execute('SELECT * FROM bookings WHERE code = ?', (code,)).fetchone())


def cancel(visitor, code):
    with closing(connect()) as db, db:
        db.execute('BEGIN IMMEDIATE')
        row = db.execute('SELECT * FROM bookings WHERE code = ?', (code,)).fetchone()
        if not row or (visitor is not None and visitor != row['visitor']):
            raise CinemaError(404, 'Không tìm thấy vé.')
        visitor = row['visitor']
        receipt = receipt_from_row(row)
        if receipt['status'] == 'cancelled':
            return receipt
        if datetime.fromisoformat(receipt['startsAt']) <= datetime.now(VIETNAM):
            raise CinemaError(409, 'Vé của suất đã bắt đầu không thể hủy.')
        snapshot = json.loads(row['snapshot'])
        previous = snapshot.get('paymentTransaction')
        if previous:
            payment = provider_request({'transaction': previous, 'walletBalance': balance_for(db, visitor)}, '/reverse')
            if payment.get('id') != previous['id'] or payment.get('amount') != previous['amount'] or payment.get('status') not in ('refunded', 'voided'):
                raise CinemaError(502, 'Dịch vụ trả về giao dịch hoàn tiền không khớp.')
            save_wallet_balance(db, visitor, payment)
            snapshot.update(paymentTransaction=payment, paymentResult=payment['message'])
        db.execute('UPDATE bookings SET cancelled_at = ?, snapshot = ? WHERE code = ?', (datetime.now(VIETNAM).isoformat(), json.dumps(snapshot), code))
        db.execute('DELETE FROM reserved_seats WHERE booking = ?', (code,))
        return receipt_from_row(db.execute('SELECT * FROM bookings WHERE code = ?', (code,)).fetchone())
