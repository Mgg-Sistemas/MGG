import type { EventoHistorial } from '@/shared/lib/types';

const TRANSPORTES = {
  motocarga: 'MOTOCARGA',
  moto_delivery: 'MOTO DELIVERY',
} as const;

export type RetiroMotorizado = keyof typeof TRANSPORTES;

export function etiquetaRetiroMotorizado(historial?: EventoHistorial[] | null): string | undefined {
  const evento = historial?.slice().reverse().find((e) => e.evento === 'retiro_confirmado' || e.evento === 'modalidad_cambiada');
  const tipo = (evento as (EventoHistorial & { retiro_motorizado?: RetiroMotorizado }) | undefined)?.retiro_motorizado;
  return tipo ? TRANSPORTES[tipo] : undefined;
}

export function SelectorRetiroMotorizado({ valor, onChange, disabled }: {
  valor: RetiroMotorizado | null;
  onChange: (tipo: RetiroMotorizado) => void;
  disabled: boolean;
}) {
  return (
    <fieldset disabled={disabled} style={{ border: 0, margin: '.6rem 0', padding: 0, minWidth: 0 }}>
      <legend>Tipo de Delivery *</legend>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.45rem', marginTop: '.35rem' }}>
        {(Object.keys(TRANSPORTES) as RetiroMotorizado[]).map((tipo) => (
          <label key={tipo} className="card"
            style={{ display: 'flex', alignItems: 'center', gap: '.5rem', margin: 0, padding: '.55rem .75rem', cursor: 'pointer', borderColor: valor === tipo ? 'var(--primary)' : undefined }}>
            <input type="radio" name="retiro-motorizado" checked={valor === tipo} onChange={() => onChange(tipo)} />
            {TRANSPORTES[tipo]}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
