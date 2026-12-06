import type {
  Carta,
  Contrato,
  Evento,
  Juego,
  Numero,
  OpcionesSala,
  Palo,
  ResultadoBajada,
  VistaPublica,
} from '@cacarioca/shared';

/** Nombre del jugador en la vista; vacío si no está. */
export function nombreJugador(vista: VistaPublica, jugadorId: string): string {
  return vista.jugadores.find((j) => j.id === jugadorId)?.nombre ?? '';
}

const PALOS: Record<Palo, string> = {
  picas: 'picas',
  corazones: 'corazones',
  diamantes: 'diamantes',
  treboles: 'tréboles',
};

/** El selector de variación fuerza el símbolo de texto en lugar del emoji. */
const SIMBOLOS: Record<Palo, string> = {
  picas: '♠\uFE0E',
  corazones: '♥\uFE0E',
  diamantes: '♦\uFE0E',
  treboles: '♣\uFE0E',
};

export function simboloPalo(palo: Palo): string {
  return SIMBOLOS[palo];
}

const RANGOS: Partial<Record<Numero, string>> = { 1: 'A', 11: 'J', 12: 'Q', 13: 'K' };

/** Número como se lee en la carta: A, 2–10, J, Q o K. */
export function rangoDe(numero: Numero): string {
  return RANGOS[numero] ?? String(numero);
}

/** Nombre de la carta, como «7 de corazones», «As de picas» o «Comodín». */
export function nombreCarta(carta: Carta): string {
  if (carta.tipo === 'comodin') return 'Comodín';
  const rango = carta.numero === 1 ? 'As' : rangoDe(carta.numero);
  return `${rango} de ${PALOS[carta.palo]}`;
}

/** Carta con artículo, para usarla dentro de una frase. */
function conArticulo(carta: Carta): string {
  return carta.tipo === 'comodin' ? 'un comodín' : `el ${nombreCarta(carta)}`;
}

/** Frase de un evento en segunda persona si es del propio jugador; `null` si no se anuncia. */
export function textoEvento(evento: Evento, vista: VistaPublica): string | null {
  const propio = (jugadorId: string) => jugadorId === vista.jugadorId;
  const nombre = (jugadorId: string) => nombreJugador(vista, jugadorId);
  switch (evento.tipo) {
    case 'robo_mazo':
      return propio(evento.jugadorId)
        ? 'Robaste del mazo'
        : `${nombre(evento.jugadorId)} robó del mazo`;
    case 'robo_pozo':
      return propio(evento.jugadorId)
        ? `Robaste ${conArticulo(evento.carta)} del pozo`
        : `${nombre(evento.jugadorId)} robó ${conArticulo(evento.carta)} del pozo`;
    case 'rebarajado':
      return 'Se acabó el mazo: se rebarajó el pozo';
    case 'bajo':
      return propio(evento.jugadorId) ? 'Te bajaste' : `${nombre(evento.jugadorId)} se bajó`;
    case 'acomodo':
      return propio(evento.jugadorId)
        ? `Acomodaste ${conArticulo(evento.carta)}`
        : `${nombre(evento.jugadorId)} acomodó ${conArticulo(evento.carta)}`;
    case 'boto':
      return propio(evento.jugadorId)
        ? `Botaste ${conArticulo(evento.carta)}`
        : `${nombre(evento.jugadorId)} botó ${conArticulo(evento.carta)}`;
    case 'fin_ronda': {
      const { ganadorId, ronda } = evento.resultado;
      if (ganadorId === null) return `Se acabó el mazo: la ronda ${ronda} terminó sin ganador`;
      return propio(ganadorId)
        ? `Ganaste la ronda ${ronda}`
        : `${nombre(ganadorId)} ganó la ronda ${ronda}`;
    }
    case 'nueva_ronda':
      return `Empieza la ronda ${evento.ronda}`;
    case 'fin_partida':
      return propio(evento.ganadorId)
        ? '¡Ganaste la partida!'
        : `${nombre(evento.ganadorId)} ganó la partida`;
    case 'turno':
      return null;
  }
}

/** Frases de los eventos de una acción unidas; la primera se marca si la aplicó el servidor. */
export function textoEventos(
  eventos: readonly Evento[],
  automatica: boolean,
  vista: VistaPublica,
): string {
  const frases = eventos.flatMap((evento) => textoEvento(evento, vista) ?? []);
  if (automatica && frases.length > 0) frases[0] = `${frases[0]} (automática)`;
  return frases.join('. ');
}

/** Reglas de la sala en el orden en que se muestran: nombre, valor y una explicación. */
export function reglasDeSala(
  opciones: OpcionesSala,
): { nombre: string; valor: string; detalle: string }[] {
  return [
    {
      nombre: 'Tiempo de turno',
      valor: opciones.segundosTurno === 0 ? 'Sin límite' : `${opciones.segundosTurno} s`,
      detalle:
        opciones.segundosTurno === 0
          ? 'Cada uno se toma el tiempo que quiera; si alguien se desconecta, el servidor juega por él'
          : 'Si no juegas a tiempo, el servidor juega por ti',
    },
    {
      nombre: 'Ronda de 3 escalas',
      valor: opciones.tresEscalas ? 'Sí' : 'No',
      detalle: opciones.tresEscalas
        ? 'Se juegan las 9 rondas'
        : 'Se salta la ronda de 3 escalas: la partida tiene 8 rondas',
    },
  ];
}

function cantidad(n: number, singular: string, plural: string): string {
  return `${n} ${n === 1 ? singular : plural}`;
}

export function cantidadCartas(n: number): string {
  return cantidad(n, 'carta', 'cartas');
}

/** Tríos y escalas en palabras, como «2 tríos» o «1 trío y 2 escalas». */
export function textoCombinaciones(trios: number, escalas: number): string {
  const partes = [
    trios > 0 && cantidad(trios, 'trío', 'tríos'),
    escalas > 0 && cantidad(escalas, 'escala', 'escalas'),
  ].filter((p): p is string => typeof p === 'string');
  return partes.length === 0 ? 'ningún juego' : partes.join(' y ');
}

export function textoContrato(contrato: Contrato): string {
  if (contrato.larga) return `escala ${contrato.larga}`;
  return textoCombinaciones(contrato.trios, contrato.escalas);
}

/** Nombre del juego de la mesa, como «Trío de 7 de Ana» o «Escala de corazones del 4 al 8 de Beto». */
export function nombreJuego(juego: Juego, vista: VistaPublica): string {
  const dueno =
    juego.jugadorId === vista.jugadorId ? 'tuyo' : `de ${nombreJugador(vista, juego.jugadorId)}`;
  if (juego.tipo === 'trio') return `Trío de ${rangoDe(juego.numero)} ${dueno}`;
  if (juego.tipo === 'larga') return `Escala ${juego.larga} ${dueno}`;
  const ultimo = ((juego.inicio - 1 + juego.cartas.length - 1) % 13) + 1;
  return `Escala de ${PALOS[juego.palo]} del ${rangoDe(juego.inicio)} al ${rangoDe(ultimo as Numero)} ${dueno}`;
}

/** Qué hacer ahora, según la fase y el momento del turno. */
export function pistaDeAccion(vista: VistaPublica): string {
  if (vista.fase.tipo !== 'jugando') return '';
  if (vista.turnoDe !== vista.jugadorId) return 'Espera tu turno…';
  if (vista.paso === 'robar') return 'Roba del mazo o del pozo';
  if (vista.puedeBajarse) return 'Arma tu contrato y bájate, o bota una carta';
  if (vista.puedeAcomodar) return 'Acomoda cartas en los juegos de la mesa o bota una carta';
  const propio = vista.jugadores.find((j) => j.id === vista.jugadorId);
  if (!propio?.bajado) return 'Bota una carta. En tu primer turno de la ronda no puedes bajarte';
  return 'Bota una carta para terminar tu turno';
}

/** Por qué los grupos armados no sirven para bajarse; vacío si sirven. */
export function motivoBajada(resultado: ResultadoBajada, contrato: Contrato): string {
  if (resultado.ok) return '';
  switch (resultado.error) {
    case 'CARTA_NO_ESTA_EN_MANO':
      return 'Alguna carta de tus grupos ya no está en tu mano';
    case 'COMBINACION_INVALIDA':
      return `El grupo ${resultado.grupo + 1} no es un trío de 3 cartas ni una escala de 4`;
    case 'CONTRATO_INCOMPLETO':
      if (resultado.trios === 0 && resultado.escalas === 0) {
        return `Arma los grupos del contrato: ${textoContrato(contrato)}`;
      }
      return `Tus grupos forman ${textoCombinaciones(resultado.trios, resultado.escalas)}; la ronda pide ${textoContrato(contrato)}`;
  }
}
