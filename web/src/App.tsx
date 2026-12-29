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
            <img src="/icon.svg" alt="" width="34" height="34" />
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
      <main id="content">
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/quadras/:slug" element={<CourtPage key={pathname} />} />
          <Route path="/reservas" element={<HistoryPage />} />
          <Route path="/reservas/:id" element={<BookingPage key={pathname} />} />
          <Route
            path="*"
            element={
              <section className="container page empty">
                <h1>Bola fora</h1>
                <p>Esta página não existe.</p>
                <Link to="/">Ver as quadras</Link>
              </section>
            }
          />
        </Routes>
      </main>
      <footer className="site-footer">
        <div className="container">
          <strong>{BRAND}</strong>
          <span>Projeto de demonstração. Nenhum pagamento é real.</span>
        </div>
      </footer>
    </>
  );
}
