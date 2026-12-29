import { useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, ApiError, type Court, type Duration } from '../api';
import { validateCustomer, type Customer, type CustomerErrors } from '../checkout';
import { addMinutes, formatMoney, formatRange, priceFor, type Day } from '../format';

const FIELDS = [
  { name: 'name', label: 'Nome completo', type: 'text', autoComplete: 'name', maxLength: 120 },
  { name: 'email', label: 'E-mail', type: 'email', autoComplete: 'email', maxLength: 254 },
] as const;

interface Props {
  court: Court;
  day: Day;
  time: string | null;
  duration: Duration;
  onSlotLost: () => void;
}

export function CheckoutForm({ court, day, time, duration, onSlotLost }: Props) {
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
    setFailure('');
    const found = validateCustomer(customer);
    setErrors(found);
    if (time === null) {
      setFailure('Escolha um horário antes de continuar.');
      return;
    }
    const firstInvalid = FIELDS.find((field) => found[field.name]);
    if (firstInvalid) {
      formRef.current?.querySelector<HTMLInputElement>(`#${firstInvalid.name}`)?.focus();
      return;
    }

    const body = {
      courtSlug: court.slug,
      date: day.date,
      time,
      duration,
      customer: { name: customer.name.trim(), email: customer.email.trim() },
    };
    // Retrying the same data reuses the key, so a lost reply does not make a second booking.
    const fingerprint = JSON.stringify(body);
    if (attempt.current.body !== fingerprint) attempt.current = { body: fingerprint, key: crypto.randomUUID() };

    setSending(true);
    try {
      const { booking } = await api.createBooking(attempt.current.key, body);
      // If the gateway is down the booking page explains it and offers a retry.
      await api.startPayment(booking.id).catch(() => undefined);
      navigate(`/reservas/${booking.id}`);
    } catch (reason) {
      const error = reason as ApiError;
      setFailure(error.message);
      setSending(false);
      if (error.code === 'slot_taken' || error.code === 'slot_unavailable') onSlotLost();
    }
  }

  return (
    <form ref={formRef} className="checkout" onSubmit={submit} noValidate>
      <h2>Sua reserva</h2>
      <p className="summary" aria-live="polite">
        {time === null
          ? 'Escolha um dia e um horário.'
          : `${day.label}, ${formatRange(time, addMinutes(time, duration))}`}
      </p>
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
        <strong>{formatMoney(priceFor(court.priceCents, duration))}</strong>
      </p>
      {failure && (
        <p className="field-error" role="alert">
          {failure}
        </p>
      )}
      <button className="button" disabled={sending}>
        {sending ? 'Reservando…' : 'Reservar e gerar Pix'}
      </button>
    </form>
  );
}
