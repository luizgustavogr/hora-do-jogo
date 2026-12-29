import { useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, ApiError, type Product } from '../api';
import { validateCustomer, type Customer, type CustomerErrors } from '../checkout';
import { formatMoney } from '../format';

const FIELDS = [
  { name: 'name', label: 'Nome completo', type: 'text', autoComplete: 'name', maxLength: 120 },
  { name: 'email', label: 'E-mail', type: 'email', autoComplete: 'email', maxLength: 254 },
] as const;

export function CheckoutForm({ product }: { product: Product }) {
  const navigate = useNavigate();
  const formRef = useRef<HTMLFormElement>(null);
  const attempt = useRef({ body: '', key: '' });
  const [customer, setCustomer] = useState<Customer>({ name: '', email: '' });
  const [errors, setErrors] = useState<CustomerErrors>({});
  const [failure, setFailure] = useState('');
  const [sending, setSending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (sending) return;
    const found = validateCustomer(customer);
    setErrors(found);
    const firstInvalid = FIELDS.find((field) => found[field.name]);
    if (firstInvalid) {
      formRef.current?.querySelector<HTMLInputElement>(`#${firstInvalid.name}`)?.focus();
      return;
    }

    // Retrying the same data reuses the key, so a lost reply does not create a second order.
    const body = JSON.stringify(customer);
    if (attempt.current.body !== body) attempt.current = { body, key: crypto.randomUUID() };

    setSending(true);
    setFailure('');
    try {
      const { order } = await api.createOrder(attempt.current.key, product.slug, {
        name: customer.name.trim(),
        email: customer.email.trim(),
      });
      // If the gateway is down the order page explains it and offers a retry.
      await api.startPayment(order.id).catch(() => undefined);
      navigate(`/pedidos/${order.id}`);
    } catch (error) {
      setFailure((error as ApiError).message);
      setSending(false);
    }
  }

  return (
    <form ref={formRef} className="checkout" onSubmit={submit} noValidate>
      <h2>Comprar com Pix</h2>
      {FIELDS.map((field) => (
        <div key={field.name} className="field">
          <label htmlFor={field.name}>{field.label}</label>
          <input
            id={field.name}
            type={field.type}
            autoComplete={field.autoComplete}
            maxLength={field.maxLength}
            value={customer[field.name]}
            onChange={(event) => setCustomer({ ...customer, [field.name]: event.target.value })}
            aria-invalid={Boolean(errors[field.name])}
            aria-describedby={errors[field.name] ? `${field.name}-error` : undefined}
          />
          {errors[field.name] && (
            <p id={`${field.name}-error`} className="field-error">
              {errors[field.name]}
            </p>
          )}
        </div>
      ))}
      <p className="total">
        <span>Total</span>
        <strong>{formatMoney(product.priceCents)}</strong>
      </p>
      {failure && (
        <p className="field-error" role="alert">
          {failure}
        </p>
      )}
      <button className="button" disabled={sending}>
        {sending ? 'Gerando Pix…' : 'Gerar Pix'}
      </button>
    </form>
  );
}
