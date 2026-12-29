import type { Slot } from '../api';
import type { Day } from '../format';
import { ErrorBox, Loading } from './Feedback';

interface Props {
  days: Day[];
  date: string;
  onDate: (date: string) => void;
  slots: Slot[] | null;
  error?: string;
  onRetry: () => void;
  hour: number | null;
  onHour: (hour: number) => void;
}

const SLOT_NOTE: Record<Slot['status'], string> = { free: '', taken: 'reservado', past: 'encerrado' };

export function SlotPicker({ days, date, onDate, slots, error, onRetry, hour, onHour }: Props) {
  return (
    <section className="picker" aria-label="Dia e horário">
      <h2>Escolha o dia</h2>
      <div className="days" role="group" aria-label="Dia">
        {days.map((day) => (
          <button
            key={day.date}
            type="button"
            aria-pressed={day.date === date}
            aria-label={day.label}
            onClick={() => onDate(day.date)}
          >
            <span>{day.weekday}</span>
            <strong>{day.day}</strong>
          </button>
        ))}
      </div>

      <h2>Escolha o horário</h2>
      {error ? (
        <ErrorBox message={error} onRetry={onRetry} />
      ) : !slots ? (
        <Loading>Buscando horários…</Loading>
      ) : slots.every((slot) => slot.status !== 'free') ? (
        <p>Nenhum horário livre neste dia. Tente outro.</p>
      ) : (
        <div className="hours" role="group" aria-label="Horário">
          {slots.map((slot) => (
            <button
              key={slot.hour}
              type="button"
              aria-pressed={slot.hour === hour}
              aria-label={`${slot.hour}h ${SLOT_NOTE[slot.status]}`.trim()}
              disabled={slot.status !== 'free'}
              onClick={() => onHour(slot.hour)}
            >
              {slot.hour}h
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
