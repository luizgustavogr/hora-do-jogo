import { useCallback } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api';
import { CheckoutForm } from '../components/CheckoutForm';
import { ErrorBox, Loading } from '../components/Feedback';
import { CATEGORY_LABEL } from '../format';
import { useLoad } from '../useLoad';

export function ProductPage() {
  const { slug = '' } = useParams();
  const { data, error, retry } = useLoad(useCallback(() => api.product(slug), [slug]));

  if (error) return <ErrorBox message={error.message} onRetry={error.status === 404 ? undefined : retry} />;
  if (!data) return <Loading />;
  const { product } = data;

  return (
    <>
      <Link to="/" className="back">
        ← Todos os modelos
      </Link>
      <div className="product">
        <article className={`folder ${product.category}`}>
          <span className="tab">{CATEGORY_LABEL[product.category]}</span>
          <div className="folder-body">
            <h1>{product.name}</h1>
            <p>{product.description}</p>
          </div>
        </article>
        <CheckoutForm product={product} />
      </div>
    </>
  );
}
