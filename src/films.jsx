import { useState } from 'react';
import { ArrowRight, CalendarDays, Clock3, Film, SearchX, Ticket } from 'lucide-react';
import { EmptyState, normalizeSearch } from '@cop-store/ui';
import { bookingLink, dayLabel, money, movieLink } from './model';

function FilmMeta({ movie }) {
  return (
    <div className="film-meta">
      <span className="rating" aria-label={'Phân loại ' + movie.rating}>{movie.rating}</span>
      <span>{movie.genre}</span>
      <span><Clock3 size={15} aria-hidden="true" /> {movie.minutes} phút</span>
    </div>
  );
}

function FilmCard({ movie }) {
  return (
    <article className="film-card">
      <a className="poster-link" href={movieLink(movie.id)} aria-label={'Xem phim ' + movie.title}>
        <img src={movie.poster} alt="" loading="lazy" />
        <span className="rating">{movie.rating}</span>
      </a>
      <div className="film-info">
        <h3><a href={movieLink(movie.id)}>{movie.title}</a></h3>
        <p>{movie.genre} · {movie.minutes} phút</p>
        <a className="button button-soft" href={movieLink(movie.id) + '#suat-chieu'}><Ticket size={17} aria-hidden="true" /> Đặt vé</a>
      </div>
    </article>
  );
}

export function FilmGrid({ movies, query = '', home = false }) {
  const [genre, setGenre] = useState('');
  const genres = [...new Set(movies.map((movie) => movie.genre))];
  const term = normalizeSearch(query);
  const visible = movies.filter((movie) =>
    (!genre || genre === movie.genre) &&
    normalizeSearch(movie.title + ' ' + movie.genre).includes(term));
  const Heading = home ? 'h2' : 'h1';

  return (
    <section className={home ? 'page-width film-section' : 'page-width inside film-section'} id="phim" aria-labelledby="movies-title">
      <div className="section-heading">
        <Heading id="movies-title">{query ? 'Kết quả tìm phim' : 'Phim đang chiếu'}</Heading>
        {query && <p>Từ khóa “{query}”</p>}
      </div>
      <div className="filter-row" aria-label="Lọc theo thể loại">
        {['', ...genres].map((name) => <button className="filter" type="button" key={name || 'all'} aria-pressed={genre === name} onClick={() => setGenre(name)}>{name || 'Tất cả'}</button>)}
      </div>
      {visible.length ? (
        <div className="film-grid">{visible.map((movie) => <FilmCard key={movie.id} movie={movie} />)}</div>
      ) : <EmptyState icon={SearchX} title="Không tìm thấy phim" description="Thử một từ khóa hoặc thể loại khác." href="#/phim" action="Xem tất cả phim" />}
    </section>
  );
}

export function Home({ movies, screenings }) {
  const featured = movies[0];
  const upcoming = [...screenings].sort((left, right) => left.startsAt.localeCompare(right.startsAt)).slice(0, 4);
  return (
    <>
      <section className="feature" aria-labelledby="feature-title">
        <img className="feature-image" src={featured.image || featured.poster} alt="" fetchPriority="high" />
        <div className="page-width feature-inner">
          <div className="feature-copy">
            <FilmMeta movie={featured} />
            <h1 id="feature-title">{featured.title}</h1>
            <p>{featured.description}</p>
            <div className="actions">
              <a className="button button-primary" href={movieLink(featured.id) + '#suat-chieu'}><Ticket size={19} aria-hidden="true" /> Đặt vé</a>
              <a className="button button-outline" href={movieLink(featured.id)}>Chi tiết phim <ArrowRight size={17} aria-hidden="true" /></a>
            </div>
          </div>
        </div>
      </section>
      <FilmGrid movies={movies} home />
      {upcoming.length > 0 && (
        <section className="page-width upcoming-section" aria-labelledby="upcoming-heading">
          <div className="section-heading upcoming-heading">
            <h2 id="upcoming-heading">Suất chiếu sắp tới</h2>
            <a className="text-link" href="#/lich-chieu">Xem lịch chiếu <ArrowRight size={16} aria-hidden="true" /></a>
          </div>
          <div className="upcoming-grid">{upcoming.map((show) => (
            <a className="panel upcoming-show" key={show.id} href={bookingLink(show.id)}>
              <span className="upcoming-time">{show.time}</span>
              <span><strong>{movies.find((movie) => movie.id === show.movie)?.title}</strong><small>{dayLabel(show.date)} · {show.room}</small></span>
              <ArrowRight size={17} aria-hidden="true" />
            </a>
          ))}</div>
        </section>
      )}
    </>
  );
}

export function Showtimes({ movies, screenings, forMovie }) {
  const [chosenDate, setChosenDate] = useState('');
  const relevant = forMovie ? screenings.filter((show) => show.movie === forMovie.id) : screenings;
  const dates = [...new Set(relevant.map((show) => show.date))].sort();
  const date = dates.includes(chosenDate) ? chosenDate : dates[0];
  const availableMovies = forMovie ? [forMovie] : movies;
  const Heading = forMovie ? 'h2' : 'h1';

  return (
    <section className={forMovie ? 'page-width film-section' : 'page-width inside'} id="suat-chieu" aria-labelledby="schedule-heading" tabIndex={-1}>
      <div className="section-heading"><Heading id="schedule-heading">{forMovie ? 'Suất chiếu' : 'Lịch chiếu'}</Heading></div>
      {dates.length ? (
        <>
          <div className="filter-row dates" aria-label="Ngày chiếu">
            {dates.map((value) => (
              <button className="filter" type="button" key={value} aria-pressed={date === value} onClick={() => setChosenDate(value)}>
                <CalendarDays size={16} aria-hidden="true" /> {dayLabel(value)}
              </button>
            ))}
          </div>
          <div className="schedule-list">
            {availableMovies.map((movie) => {
              const shows = relevant.filter((show) => show.movie === movie.id && show.date === date);
              if (!shows.length) return null;
              return (
                <article className="schedule-card" key={movie.id}>
                  {!forMovie && <a className="schedule-poster" href={movieLink(movie.id)} aria-label={'Xem phim ' + movie.title}><img src={movie.poster} alt="" loading="lazy" /></a>}
                  <div>
                    {!forMovie && <h2><a href={movieLink(movie.id)}>{movie.title}</a></h2>}
                    <p className="muted">{shows[0].room} · Vé từ {money.format(Math.min(...shows.map(({ price }) => price)))}</p>
                    <div className="showtimes">{shows.map((show) => (
                      <a key={show.id} className="button button-soft showtime" href={bookingLink(show.id)} aria-label={'Chọn suất ' + show.time + ' phim ' + movie.title}>{show.time}</a>
                    ))}</div>
                  </div>
                </article>
              );
            })}
          </div>
        </>
      ) : <EmptyState icon={CalendarDays} title="Đã hết suất chiếu" description="Bạn có thể xem lịch của các phim khác." href="#/lich-chieu" action="Xem lịch chiếu" />}
    </section>
  );
}

export function FilmDetail({ movie, screenings }) {
  return (
    <>
      <section className="page-width inside detail">
        <img src={movie.poster} className="detail-poster" alt="" />
        <div>
          <a className="text-link" href="#/phim">Tất cả phim</a>
          <h1>{movie.title}</h1>
          <FilmMeta movie={movie} />
          <p>{movie.description}</p>
          <a className="button button-primary" href={movieLink(movie.id) + '#suat-chieu'} onClick={() => document.getElementById('suat-chieu')?.scrollIntoView()}><Ticket size={18} aria-hidden="true" /> Chọn suất chiếu</a>
        </div>
      </section>
      <Showtimes movies={[movie]} screenings={screenings} forMovie={movie} />
    </>
  );
}

export function MissingPage() {
  return <div className="page-width inside"><EmptyState icon={Film} title="Không tìm thấy trang" href="#/" action="Về trang chủ" /></div>;
}
