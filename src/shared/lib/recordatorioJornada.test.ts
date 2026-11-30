import { describe, expect, it } from 'vitest';
import {
  CONFIG_DEFECTO_JORNADA,
  DESTINATARIOS_DEFECTO_JORNADA,
  ESTADO_VACIO_DIA,
  esDestinatarioReporteJornada,
  evaluarRecordatorioJornada,
  fechaEnCaracas,
  formatearHora12,
  normalizarDestinatariosMapa,
  parseHoraAMinutos,
  puedeConfigurarRecordatorioJornada,
  reemplazarDepartamentoEnMapa,
} from './recordatorioJornada';

describe('recordatorioJornada', () => {
  it('convierte marcas UTC tardías al día correcto en Caracas (-04:00)', () => {
    expect(fechaEnCaracas('2026-12-01T03:30:00Z')).toBe('2026-11-30');
    expect(fechaEnCaracas('2026-12-01T04:05:00Z')).toBe('2026-12-01');
  });

  it('antes de las 4:00 p. m. (Lun-Sab) no activa el aviso ni notifica', () => {
    const lunes1555 = new Date('2026-11-30T15:55:00-04:00');
    const r = evaluarRecordatorioJornada(lunes1555, CONFIG_DEFECTO_JORNADA, ESTADO_VACIO_DIA);
    expect(r.esDiaHabil).toBe(true);
    expect(r.hitoAlcanzado).toBe(0);
    expect(r.avisoActivo).toBe(false);
    expect(r.mostrarBanner).toBe(false);
    expect(r.hitoANotificar).toBeNull();
  });

  it('a las 4:00 p. m. activa hito 1, resalta el botón y pide notificar hito 1 una sola vez', () => {
    const lunes1600 = new Date('2026-11-30T16:00:00-04:00');
    const r1 = evaluarRecordatorioJornada(lunes1600, CONFIG_DEFECTO_JORNADA, ESTADO_VACIO_DIA);
    expect(r1.hitoAlcanzado).toBe(1);
    expect(r1.avisoActivo).toBe(true);
    expect(r1.mostrarBanner).toBe(true);
    expect(r1.hitoANotificar).toBe(1);

    const rYaNotif = evaluarRecordatorioJornada(lunes1600, CONFIG_DEFECTO_JORNADA, {
      ...ESTADO_VACIO_DIA,
      hito1Notificado: true,
    });
    expect(rYaNotif.avisoActivo).toBe(true);
    expect(rYaNotif.hitoANotificar).toBeNull();
  });

  it('a las 4:30 p. m. dispara segundo aviso (hito 2) incluso si el hito 1 fue pospuesto', () => {
    const sabado1630 = new Date('2026-12-05T16:30:00-04:00');
    const r = evaluarRecordatorioJornada(sabado1630, CONFIG_DEFECTO_JORNADA, {
      hito1Notificado: true,
      hito2Notificado: false,
      enviado: false,
      pospuestoHito: 1,
    });
    expect(r.esDiaHabil).toBe(true);
    expect(r.hitoAlcanzado).toBe(2);
    expect(r.avisoActivo).toBe(true);
    expect(r.mostrarBanner).toBe(true);
    expect(r.hitoANotificar).toBe(2);
  });

  it('desactiva todo el resto del día cuando ya se marcó enviado', () => {
    const lunes1700 = new Date('2026-11-30T17:00:00-04:00');
    const r = evaluarRecordatorioJornada(lunes1700, CONFIG_DEFECTO_JORNADA, {
      hito1Notificado: true,
      hito2Notificado: true,
      enviado: true,
    });
    expect(r.avisoActivo).toBe(false);
    expect(r.mostrarBanner).toBe(false);
    expect(r.hitoANotificar).toBeNull();
  });

  it('los domingos no activa aviso salvo que se habilite para pruebas', () => {
    const domingo1635 = new Date('2026-12-06T16:35:00-04:00');
    const rNormal = evaluarRecordatorioJornada(domingo1635, CONFIG_DEFECTO_JORNADA, ESTADO_VACIO_DIA);
    expect(rNormal.esDiaHabil).toBe(false);
    expect(rNormal.avisoActivo).toBe(false);

    const rPrueba = evaluarRecordatorioJornada(
      domingo1635,
      { ...CONFIG_DEFECTO_JORNADA, incluirDomingo: true },
      ESTADO_VACIO_DIA,
    );
    expect(rPrueba.esDiaHabil).toBe(true);
    expect(rPrueba.avisoActivo).toBe(true);
    expect(rPrueba.hitoANotificar).toBe(2);
  });

  it('parseHoraAMinutos y formatearHora12 funcionan con horarios de prueba', () => {
    expect(parseHoraAMinutos('16:30', 0)).toBe(990);
    expect(formatearHora12('16:00')).toBe('4:00 p. m.');
    expect(formatearHora12('16:30')).toBe('4:30 p. m.');
  });

  it('filtra destinatarios por módulo: ARCHIVO E IMPUESTOS en retenciones/admin, LABORATORIO en acopio, más admins', () => {
    expect(esDestinatarioReporteJornada({ modulo: 'retenciones', tieneEscritura: true, isAdmin: true, departamento: 'Sistemas' })).toBe(true);
    expect(esDestinatarioReporteJornada({ modulo: 'retenciones', tieneEscritura: true, isAdmin: false, departamento: 'ARCHIVO E IMPUESTOS' })).toBe(true);
    expect(esDestinatarioReporteJornada({ modulo: 'administracion', tieneEscritura: true, isAdmin: false, departamento: '  archivo e   impuestos ' })).toBe(true);
    expect(esDestinatarioReporteJornada({ modulo: 'acopio', tieneEscritura: true, isAdmin: false, departamento: 'ARCHIVO E IMPUESTOS' })).toBe(false);
    expect(esDestinatarioReporteJornada({ modulo: 'acopio', tieneEscritura: true, isAdmin: false, departamento: 'LABORATORIO' })).toBe(true);
    expect(esDestinatarioReporteJornada({ modulo: 'acopio', tieneEscritura: false, isAdmin: false, departamento: 'LABORATORIO' })).toBe(false);
  });

  it('actualiza en cascada el mapa de destinatarios al renombrar un departamento', () => {
    const base = normalizarDestinatariosMapa(DESTINATARIOS_DEFECTO_JORNADA);
    const { mapa, cambio } = reemplazarDepartamentoEnMapa(base, 'LABORATORIO', 'CONTROL DE CALIDAD');
    expect(cambio).toBe(true);
    expect(mapa.acopio.departamentos).toEqual(['CONTROL DE CALIDAD']);
    expect(mapa.retenciones.departamentos).toEqual(['ARCHIVO E IMPUESTOS']);
    expect(esDestinatarioReporteJornada({
      modulo: 'acopio',
      tieneEscritura: true,
      isAdmin: false,
      departamento: 'Control de Calidad',
      destinatarios: mapa,
    })).toBe(true);
  });

  it('permite configurar el aviso solo a administradores y al departamento de Sistemas', () => {
    expect(puedeConfigurarRecordatorioJornada({ isAdmin: true, departamento: 'Administración' })).toBe(true);
    expect(puedeConfigurarRecordatorioJornada({ isAdmin: false, departamento: 'SISTEMAS' })).toBe(true);
    expect(puedeConfigurarRecordatorioJornada({ isAdmin: false, departamento: '  Departamento de Sistemas ' })).toBe(true);
    expect(puedeConfigurarRecordatorioJornada({ isAdmin: false, departamento: 'ARCHIVO E IMPUESTOS' })).toBe(false);
    expect(puedeConfigurarRecordatorioJornada({ isAdmin: false, departamento: 'LABORATORIO' })).toBe(false);
    expect(puedeConfigurarRecordatorioJornada({ isAdmin: false, departamento: null })).toBe(false);
  });
});
