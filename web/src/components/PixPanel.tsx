import { QRCodeSVG } from 'qrcode.react';
import { useEffect, useState } from 'react';
import type { Payment } from '../api';
import { formatCountdown } from '../format';

export function PixPanel({ payment }: { payment: Payment }) {
  const [now, setNow] = useState(Date.now);
  const [copyLabel, setCopyLabel] = useState('Copiar código');
  const code = payment.pixCode ?? '';
  const left = new Date(payment.expiresAt ?? now).getTime() - now;

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopyLabel('Copiado');
    } catch {
      setCopyLabel('Selecione e copie o código');
    }
    setTimeout(() => setCopyLabel('Copiar código'), 2500);
  }

  return (
    <div className="pix">
      <QRCodeSVG value={code} size={176} marginSize={2} title="QR Code do Pix" />
      <div>
        <p>{left > 0 ? <>Este Pix vence em <strong>{formatCountdown(left)}</strong>.</> : 'Prazo encerrado. Confirmando a situação…'}</p>
        <label htmlFor="pix-code">Pix copia e cola</label>
        <input id="pix-code" readOnly value={code} onFocus={(event) => event.target.select()} />
        <button type="button" className="button" onClick={copy} aria-live="polite">
          {copyLabel}
        </button>
      </div>
    </div>
  );
}
