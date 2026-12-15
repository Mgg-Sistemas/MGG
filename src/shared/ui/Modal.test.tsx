import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('react-dom', () => ({ createPortal: (children: ReactNode) => children }));
import { Modal, ModalesEnVentana } from './Modal';

afterEach(() => vi.unstubAllGlobals());

describe('ventanas de Retenciones', () => {
  it('aplica el tamaño de ventana al modal dentro del contexto y conserva minimizar', () => {
    vi.stubGlobal('document', { body: {} });
    vi.stubGlobal('window', { location: { hash: '#/app/retenciones' } });
    const html = renderToStaticMarkup(<ModalesEnVentana><Modal size="lg" title="Formulario" onClose={() => {}}>Datos</Modal></ModalesEnVentana>);
    expect(html).toContain('modal-en-ventana');
    expect(html).toContain('modal-lg');
    expect(html).toContain('aria-label="Minimizar"');
    expect(html).toContain('aria-label="Pantalla completa"');
  });
  it('no cambia las ventanas de otros módulos ni las confirmaciones compactas', () => {
    vi.stubGlobal('document', { body: {} });
    const otros = renderToStaticMarkup(<Modal onClose={() => {}}>Otro módulo</Modal>);
    const confirmacion = renderToStaticMarkup(<ModalesEnVentana><Modal compact onClose={() => {}}>Confirmar</Modal></ModalesEnVentana>);
    expect(otros).not.toContain('modal-en-ventana');
    expect(otros).toContain('aria-label="Pantalla completa"');
    expect(confirmacion).not.toContain('modal-en-ventana');
    expect(confirmacion).not.toContain('aria-label="Pantalla completa"');
  });
});
