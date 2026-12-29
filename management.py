import re
from contextlib import closing
from datetime import datetime, timedelta
from uuid import uuid4

from cinema import MOVIES, VIETNAM, CinemaError, connect, movie_view, receipt_from_row, screening_view

POSTERS = {movie['poster'] for movie in MOVIES.values()}
ROOMS = tuple(f'Phòng {number}' for number in range(1, 7))
RATINGS = ('P', 'T13', 'T16', 'T18')


def text(value, limit, label):
    if not isinstance(value, str) or not 1 <= len(value.strip()) <= limit:
        raise CinemaError(400, f'{label} không hợp lệ.')
    return value.strip()


def whole_number(value, minimum, maximum, label):
    if type(value) is not int or not minimum <= value <= maximum:
        raise CinemaError(400, f'{label} phải nằm trong khoảng {minimum}–{maximum}.')
    return value


def visibility(data):
    active = data.get('active')
    if type(active) is not bool:
        raise CinemaError(400, 'Chọn trạng thái hiển thị.')
    return int(active)


def overview():
    with closing(connect()) as db:
        movies = [movie_view(row) for row in db.execute('SELECT * FROM movies ORDER BY rowid')]
        screenings = [
            {**screening_view(row), 'title': row['title'], 'sold': row['sold']}
            for row in db.execute('''SELECT screenings.*, movies.title,
                (SELECT COUNT(*) FROM reserved_seats WHERE screening = screenings.id) AS sold
                FROM screenings JOIN movies ON movies.id = screenings.movie
                WHERE starts_at > ? ORDER BY starts_at''', (datetime.now(VIETNAM).isoformat(),))
        ]
        tickets = [
            {**receipt_from_row(row), 'customer': row['name'] or 'Khách chưa liên kết'}
            for row in db.execute("""SELECT bookings.*, accounts.name FROM bookings
                LEFT JOIN accounts ON bookings.visitor = 'account-' || accounts.id
                ORDER BY created_at DESC""")
        ]
        customers = [
            dict(row) for row in db.execute("""SELECT username, name,
                (SELECT COUNT(*) FROM bookings WHERE visitor = 'account-' || accounts.id) AS tickets
                FROM accounts WHERE role = 'customer' ORDER BY name""")
        ]
        return {'movies': movies, 'screenings': screenings, 'tickets': tickets, 'customers': customers,
                'posters': sorted(POSTERS), 'rooms': ROOMS, 'ratings': RATINGS}


def save_movie(data, movie_id=None):
    title = text(data.get('title'), 100, 'Tên phim')
    genre = text(data.get('genre'), 36, 'Thể loại')
    minutes = whole_number(data.get('minutes'), 20, 300, 'Thời lượng')
    rating = text(data.get('rating'), 4, 'Phân loại')
    poster = text(data.get('poster'), 100, 'Poster')
    description = text(data.get('description'), 1200, 'Tóm tắt')
    active = visibility(data)
    if rating not in RATINGS or poster not in POSTERS:
        raise CinemaError(400, 'Chọn phân loại và poster hợp lệ.')
    with closing(connect()) as db, db:
        fields = (title, genre, minutes, rating, poster, description, active)
        if movie_id is None:
            movie_id = 'phim-' + uuid4().hex[:12]
            db.execute('INSERT INTO movies (title, genre, minutes, rating, poster, description, active, id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
                       (*fields, movie_id))
        else:
            updated = db.execute('UPDATE movies SET title = ?, genre = ?, minutes = ?, rating = ?, poster = ?, description = ?, active = ? WHERE id = ?',
                                 (*fields, movie_id))
            if not updated.rowcount:
                raise CinemaError(404, 'Không tìm thấy phim.')
        return movie_view(db.execute('SELECT * FROM movies WHERE id = ?', (movie_id,)).fetchone())


def save_screening(data, show_id=None):
    movie = text(data.get('movie'), 64, 'Phim')
    room = text(data.get('room'), 20, 'Phòng chiếu')
    price = whole_number(data.get('price'), 1_000, 1_000_000, 'Giá vé')
    value = text(data.get('startsAt'), 16, 'Ngày giờ chiếu')
    active = visibility(data)
    if room not in ROOMS or not re.fullmatch(r'\d{4}-\d{2}-\d{2}T\d{2}:\d{2}', value):
        raise CinemaError(400, 'Chọn phòng và ngày giờ chiếu hợp lệ.')
    try:
        starts = datetime.fromisoformat(value).replace(tzinfo=VIETNAM)
    except ValueError as error:
        raise CinemaError(400, 'Ngày giờ chiếu không hợp lệ.') from error
    if starts <= datetime.now(VIETNAM):
        raise CinemaError(409, 'Suất chiếu cần bắt đầu trong tương lai.')
    with closing(connect()) as db, db:
        db.execute('BEGIN IMMEDIATE')
        film = db.execute('SELECT minutes FROM movies WHERE id = ?', (movie,)).fetchone()
        if not film:
            raise CinemaError(404, 'Không tìm thấy phim.')
        if show_id is not None:
            existing = db.execute('SELECT id FROM screenings WHERE id = ?', (show_id,)).fetchone()
            if not existing:
                raise CinemaError(404, 'Không tìm thấy suất chiếu.')
            if db.execute('SELECT 1 FROM reserved_seats WHERE screening = ? LIMIT 1', (show_id,)).fetchone():
                raise CinemaError(409, 'Suất này đã có vé đặt. Hủy hoặc xử lý vé trước khi chỉnh lịch.')
        ends = starts + timedelta(minutes=film['minutes'] + 15)
        if active and db.execute('''SELECT 1 FROM screenings WHERE room = ? AND active = 1 AND id <> ?
            AND starts_at < ? AND ends_at > ? LIMIT 1''', (room, show_id or '', ends.isoformat(), starts.isoformat())).fetchone():
            raise CinemaError(409, 'Phòng chiếu đã có suất trùng thời gian.')
        fields = (movie, room, price, starts.isoformat(), ends.isoformat(), active)
        if show_id is None:
            show_id = 'suat-' + uuid4().hex[:12]
            db.execute('INSERT INTO screenings (movie, room, price, starts_at, ends_at, active, id) VALUES (?, ?, ?, ?, ?, ?, ?)',
                       (*fields, show_id))
        else:
            db.execute('UPDATE screenings SET movie = ?, room = ?, price = ?, starts_at = ?, ends_at = ?, active = ? WHERE id = ?', (*fields, show_id))
        return screening_view(db.execute('SELECT * FROM screenings WHERE id = ?', (show_id,)).fetchone())
