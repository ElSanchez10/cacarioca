import { CONTRATOS, type VistaPublica } from '@cacarioca/shared';

/** Vista de Ana (`j1`) en su turno contra Beto (`j2`), con los cambios indicados. */
export function vistaDePrueba(cambios: Partial<VistaPublica> = {}): VistaPublica {
  return {
    version: 4,
    fase: { tipo: 'jugando' },
    ronda: 1,
    contrato: { trios: 2, escalas: 0 },
    contratos: CONTRATOS,
    jugadorId: 'j1',
    mano: [
      { id: 'corazones-7-1', tipo: 'normal', palo: 'corazones', numero: 7 },
      { id: 'comodin-1', tipo: 'comodin' },
    ],
    jugadores: [
      { id: 'j1', nombre: 'Ana', cartas: 2, bajado: false, puntos: 0, rondasGanadas: 0 },
      { id: 'j2', nombre: 'Beto', cartas: 12, bajado: false, puntos: 0, rondasGanadas: 0 },
    ],
    turnoDe: 'j1',
    pozo: { id: 'picas-13-2', tipo: 'normal', palo: 'picas', numero: 13 },
    cartasMazo: 59,
    cartasPozo: 1,
    juegos: [],
    paso: 'robar',
    puedeRobarMazo: true,
    puedeRobarPozo: true,
    puedeBajarse: false,
    puedeAcomodar: false,
    puedeBotar: false,
    acomodos: [],
    bajada: null,
    resultados: [],
    ...cambios,
  };
}
