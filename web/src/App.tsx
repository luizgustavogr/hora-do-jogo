import { useEffect } from 'react';
import { Link, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { CatalogPage } from './pages/CatalogPage';
import { HistoryPage } from './pages/HistoryPage';
import { OrderPage } from './pages/OrderPage';
import { ProductPage } from './pages/ProductPage';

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
            <img src="/icon.svg" alt="" width="28" height="28" />
            Gaveta
          </Link>
          <nav aria-label="Principal">
            <NavLink to="/" end>
              Modelos
            </NavLink>
            <NavLink to="/pedidos">Meus pedidos</NavLink>
          </nav>
        </div>
      </header>
      <main id="content" className="container">
        <Routes>
          <Route path="/" element={<CatalogPage />} />
          <Route path="/modelos/:slug" element={<ProductPage />} />
          <Route path="/pedidos" element={<HistoryPage />} />
          <Route path="/pedidos/:id" element={<OrderPage key={pathname} />} />
          <Route
            path="*"
            element={
              <section className="empty">
                <h1>Esta gaveta está vazia</h1>
                <Link to="/">Ver os modelos</Link>
              </section>
            }
          />
        </Routes>
      </main>
      <footer className="container site-footer">Projeto de demonstração. Nenhum pagamento é real.</footer>
    </>
  );
}
