import { useCallback, useDeferredValue, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, type Category } from '../api';
import { ErrorBox, Loading } from '../components/Feedback';
import { CATEGORY_LABEL, formatMoney } from '../format';
import { useLoad } from '../useLoad';

const FILTERS = [['', 'Todos'], ...Object.entries(CATEGORY_LABEL).map(([k, v]) => [k, `${v}s`])] as [
  Category | '',
  string,
][];

export function CatalogPage() {
  const [category, setCategory] = useState<Category | ''>('');
  const [search, setSearch] = useState('');
  const term = useDeferredValue(search.trim());
  const { data, error, retry } = useLoad(useCallback(() => api.products(category, term), [category, term]));

  return (
    <>
      <section className="intro">
        <h1>A papelada do trabalho por conta, já pronta.</h1>
        <p>Planilhas, documentos e checklists para baixar e usar hoje. Pague com Pix e receba o arquivo na hora.</p>
      </section>

      <div className="filters">
        <div role="group" aria-label="Filtrar por tipo">
          {FILTERS.map(([value, label]) => (
            <button key={value} type="button" aria-pressed={category === value} onClick={() => setCategory(value)}>
              {label}
            </button>
          ))}
        </div>
        <input
          type="search"
          aria-label="Buscar modelos"
          placeholder="Buscar modelos"
          maxLength={80}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>

      {error ? (
        <ErrorBox message={error.message} onRetry={retry} />
      ) : !data ? (
        <Loading />
      ) : data.products.length === 0 ? (
        <p className="empty">Nenhum modelo encontrado. Tente outra palavra ou outro tipo.</p>
      ) : (
        <ul className="catalog">
          {data.products.map((product) => (
            <li key={product.id} className={`folder ${product.category}`}>
              <span className="tab">{CATEGORY_LABEL[product.category]}</span>
              <div className="folder-body">
                <h2>
                  <Link to={`/modelos/${product.slug}`}>{product.name}</Link>
                </h2>
                <p>{product.summary}</p>
                <strong>{formatMoney(product.priceCents)}</strong>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
