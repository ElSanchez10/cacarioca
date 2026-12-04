import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { aplicar } from './aplicar.js';
import { accionAutomatica } from './automatica.js';
import { buscarBajada } from './bajada.js';
import { congelar, problemasDelEstado, problemasDeVista } from './invariantes.prueba.js';
import { iniciarPartida } from './partida.js';
import type { Accion, Estado } from './tipos.js';
import { vistaPara } from './vista.js';

/** Cualquier acción de cualquier jugador, válida o no, sobre cartas y juegos propios y ajenos. */
function accionesCualesquiera(estado: Estado): [string, Accion][] {
  const ids = [...estado.jugadores.map((j) => j.id), 'intruso'];
  const cartas = estado.jugadores.flatMap((j) => j.mano).map((c) => c.id);
  const juegos = estado.juegos.map((j) => j.id);
  const enTurno = estado.jugadores[estado.turno];
  const bajada = enTurno && buscarBajada(enTurno.mano, { trios: 3, escalas: 3 });
  const acciones: Accion[] = [
    { tipo: 'robar_mazo' },
    { tipo: 'robar_pozo' },
    { tipo: 'siguiente_ronda' },
    ...(bajada ? [{ tipo: 'bajarse', grupos: bajada } as const] : []),
    ...cartas.slice(0, 20).map((cartaId) => ({ tipo: 'botar', cartaId }) as const),
    ...cartas
      .slice(0, 10)
      .flatMap((cartaId) =>
        juegos.map((juegoId) => ({ tipo: 'acomodar', cartaId, juegoId, punta: 'abajo' }) as const),
      ),
  ];
  return ids.flatMap((id) => acciones.map((accion): [string, Accion] => [id, accion]));
}

/** Acciones que la vista de quien tiene el turno da por posibles. */
function accionesValidas(estado: Estado): [string, Accion][] {
  const enTurno = estado.jugadores[estado.turno];
  if (!enTurno) return [];
  const resultado = vistaPara(estado, enTurno.id);
  if (!resultado.ok) return [];
  const vista = resultado.valor;
  const acciones: Accion[] = [];
  if (vista.fase.tipo === 'ronda_terminada') acciones.push({ tipo: 'siguiente_ronda' });
  if (vista.puedeRobarMazo) acciones.push({ tipo: 'robar_mazo' });
  if (vista.puedeRobarPozo) acciones.push({ tipo: 'robar_pozo' });
  if (vista.puedeBajarse) {
    const grupos = buscarBajada(vista.mano, vista.contrato);
    if (grupos) acciones.push({ tipo: 'bajarse', grupos });
  }
  for (const a of vista.acomodos) {
    acciones.push({
      tipo: 'acomodar',
      cartaId: a.cartaId,
      juegoId: a.juegoId,
      ...(a.punta ? { punta: a.punta } : {}),
    });
  }
  if (vista.puedeBotar) {
    const normal = vista.mano.find((c) => c.tipo === 'normal') ?? vista.mano[0];
    if (normal) acciones.push({ tipo: 'botar', cartaId: normal.id });
  }
  return acciones.map((accion) => [enTurno.id, accion]);
}

function problemasTotales(estado: Estado): string[] {
  return [
    ...problemasDelEstado(estado),
    ...estado.jugadores.flatMap((j) => {
      const vista = vistaPara(estado, j.id);
      return vista.ok ? problemasDeVista(estado, vista.valor) : [vista.error];
    }),
  ];
}

const semillas = fc.record({
  semilla: fc.string(),
  jugadores: fc.integer({ min: 2, max: 6 }),
  elecciones: fc.array(fc.nat(), { minLength: 50, maxLength: 200 }),
});

function iniciar(semilla: string, jugadores: number): Estado {
  const resultado = iniciarPartida({
    jugadores: Array.from({ length: jugadores }, (_, i) => ({ id: `j${i}`, nombre: `J${i}` })),
    semilla,
  });
  if (!resultado.ok) throw new Error(resultado.error);
  return resultado.valor;
}

describe('invariantes', () => {
  it('ninguna acción, válida o no, rompe los invariantes ni modifica el estado recibido', () => {
    fc.assert(
      fc.property(semillas, ({ semilla, jugadores, elecciones }) => {
        let estado = congelar(iniciar(semilla, jugadores));
        for (const eleccion of elecciones) {
          const validas = accionesValidas(estado);
          const opciones = eleccion % 3 === 0 ? accionesCualesquiera(estado) : validas;
          const elegida = opciones[eleccion % Math.max(opciones.length, 1)];
          if (!elegida) break;
          const [jugadorId, accion] = elegida;
          const resultado = aplicar(estado, jugadorId, accion);
          if (!resultado.ok) continue;
          expect(resultado.valor.estado.version).toBe(estado.version + 1);
          estado = congelar(resultado.valor.estado);
          expect(problemasTotales(estado)).toEqual([]);
        }
      }),
      { numRuns: 60 },
    );
  });

  it('toda acción que la vista ofrece la acepta el motor', () => {
    fc.assert(
      fc.property(semillas, ({ semilla, jugadores, elecciones }) => {
        let estado = iniciar(semilla, jugadores);
        for (const eleccion of elecciones) {
          const validas = accionesValidas(estado);
          for (const [jugadorId, accion] of validas) {
            expect(aplicar(estado, jugadorId, accion).ok, JSON.stringify(accion)).toBe(true);
          }
          const elegida = validas[eleccion % Math.max(validas.length, 1)];
          if (!elegida) break;
          const resultado = aplicar(estado, ...elegida);
          if (!resultado.ok) throw new Error(resultado.error);
          estado = resultado.valor.estado;
        }
      }),
      { numRuns: 40 },
    );
  });

  it('la acción automática siempre se acepta y mantiene los invariantes', () => {
    fc.assert(
      fc.property(semillas, ({ semilla, jugadores, elecciones }) => {
        let estado = iniciar(semilla, jugadores);
        for (let i = 0; i < elecciones.length; i++) {
          const automatica = accionAutomatica(estado);
          if (!automatica) break;
          const resultado = aplicar(congelar(estado), automatica.jugadorId, automatica.accion);
          if (!resultado.ok) throw new Error(`${JSON.stringify(automatica)}: ${resultado.error}`);
          estado = resultado.valor.estado;
          expect(problemasDelEstado(estado)).toEqual([]);
        }
      }),
      { numRuns: 40 },
    );
  });
});
