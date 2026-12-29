import { useEffect } from 'react';
import { Link, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { BRAND } from './brand';
import { BookingPage } from './pages/BookingPage';
import { CourtPage } from './pages/CourtPage';
import { HistoryPage } from './pages/HistoryPage';
import { HomePage } from './pages/HomePage';

export function App() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return (
    <>
      <a className="skip-link" href="#content">
        Pular para o conteúdo
      </a>
      <header className="site-header">
        <div className="container">
          <Link to="/" className="brand">
            <img src="/icon.svg" alt="" width="30" height="30" />
            {BRAND}
          </Link>
          <nav aria-label="Principal">
            <NavLink to="/" end>
              Quadras
            </NavLink>
            <NavLink to="/reservas">Minhas reservas</NavLink>
          </nav>
        </div>
      </header>
      <main id="content" className="container">
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/quadras/:slug" element={<CourtPage key={pathname} />} />
          <Route path="/reservas" element={<HistoryPage />} />
          <Route path="/reservas/:id" element={<BookingPage key={pathname} />} />
          <Route
            path="*"
            element={
              <section className="empty">
                <h1>Bola fora</h1>
                <p>Esta página não existe.</p>
                <Link to="/">Ver as quadras</Link>
              </section>
            }
          />
        </Routes>
      </main>
      <footer className="container site-footer">Projeto de demonstração. Nenhum pagamento é real.</footer>
    </>
  );
}
