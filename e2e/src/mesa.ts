import {
  RONDAS,
  type Accion,
  type Carta,
  type ClientToServerEvents,
  type Contrato,
  type ServerToClientEvents,
  type VistaPublica,
} from '@cacarioca/shared';
import { io, type Socket } from 'socket.io-client';

type Cliente = Socket<ServerToClientEvents, ClientToServerEvents>;

/** Una partida que necesita más acciones que esto no termina. */
export const TOPE_ACCIONES = 6_000;
/** Plazo para que una partida termine; menor que el tiempo límite de cada prueba. */
const PLAZO_PARTIDA_MS = 60_000;
/** Plazo para cada respuesta del servidor. */
const PLAZO_RESPUESTA_MS = 5_000;
/** Acciones aceptadas que se guardan para diagnosticar un fallo. */
const LARGO_HISTORIAL = 20;
const TIPOS_DE_CARTA = new Set(['normal', 'comodin']);
/** Eventos que muestran a todos la carta que llevan. */
const EVENTOS_CON_CARTAS_VISIBLES = new Set(['robo_pozo', 'bajo', 'acomodo', 'boto']);

export interface JugadorDePrueba {
  nombre: string;
  jugadorId: string;
  token: string;
  cliente: Cliente;
  /** Última vista recibida. */
  vista: VistaPublica | undefined;
  /** Ids de la mano en cada versión recibida. */
  manos: Map<number, string[]>;
  /** Lo que todos deben ver igual en cada versión recibida. */
  publicas: Map<number, string>;
  /** Vista sin la mano propia en cada versión recibida, para buscar cartas ajenas. */
  textos: Map<number, string>;
  /** Versión de la última vista con la que actuó. */
  actuoEn: number;
}

export interface Mesa {
  url: string;
  codigo: string;
  jugadores: JugadorDePrueba[];
  /** Fallos encontrados en los mensajes y en las respuestas del servidor. */
  problemas: string[];
  /** Acciones aceptadas por el servidor. */
  acciones: number;
  /** Últimas acciones aceptadas, como `nombre tipo@versión`. */
  historial: string[];
  /** Si es falso, los jugadores no actúan al recibir una vista. */
  automatica: boolean;
  /** Si el servidor puede actuar por un jugador sin que sea un problema. */
  permitirAutomaticas: boolean;
  /** Al aceptarse esta cantidad de acciones, la mesa deja de ser automática y avisa. */
  pausa: { en: number; avisar: () => void } | null;
  /** Acciones enviadas que aún no tienen respuesta. */
  enCurso: Set<Promise<void>>;
  /** Ids de los jugadores que ya recibieron la vista de la partida terminada. */
  terminados: Set<string>;
  /** Se cumple cuando todos recibieron la vista de la partida terminada o se superó el tope. */
  terminada: Promise<void>;
  avisarFin: () => void;
}

async function conectar(url: string): Promise<Cliente> {
  const cliente: Cliente = io(url, {
    transports: ['websocket'],
    forceNew: true,
    reconnection: false,
  });
  await new Promise<void>((resolve, reject) => {
    cliente.once('connect', () => resolve());
    cliente.once('connect_error', reject);
  });
  return cliente;
}

/** Número que queda `pasos` posiciones después, dando la vuelta de la K al As. */
function avanzar(numero: number, pasos: number): number {
  return ((((numero - 1 + pasos) % 13) + 13) % 13) + 1;
}

function puntosDe(carta: Carta): number {
  if (carta.tipo === 'comodin') return 30;
  return carta.numero === 1 ? 20 : Math.min(carta.numero, 10);
}

/**
 * Qué tanto sirve una carta para el contrato: en tríos, cuántas del mismo número hay, hasta 3;
 * en escalas, cuántos números del mismo palo hay en la mejor ventana de 4 que la contiene. Las
 * cartas que sobran (una cuarta del mismo número o un duplicado exacto) no sirven.
 */
function utilidad(carta: Carta, mano: readonly Carta[], contrato: Contrato): number {
  if (carta.tipo === 'comodin') return Number.POSITIVE_INFINITY;
  const normales = mano.filter((c) => c.tipo === 'normal');
  if (contrato.larga) {
    // Sirve la primera carta de cada número; en la real, más cuantos más números tenga su palo.
    const repetida = normales.some(
      (c) =>
        c.id !== carta.id &&
        c.numero === carta.numero &&
        (contrato.larga === 'sucia' || c.palo === carta.palo) &&
        normales.indexOf(c) < normales.indexOf(carta),
    );
    if (repetida) return 0;
    if (contrato.larga === 'sucia') return 1;
    return new Set(normales.filter((c) => c.palo === carta.palo).map((c) => c.numero)).size;
  }
  const mismoNumero = normales.filter((c) => c.numero === carta.numero);
  const posicion = mismoNumero.findIndex((c) => c.id === carta.id);
  const duplicada = mismoNumero.some((c, i) => i < posicion && c.palo === carta.palo);
  let valor = 0;
  if (contrato.trios > 0 && posicion < 3) valor = Math.min(mismoNumero.length, 3);
  if (contrato.escalas > 0 && !duplicada) {
    const numeros = new Set<number>(
      normales.filter((c) => c.palo === carta.palo).map((c) => c.numero),
    );
    for (let desplazamiento = 0; desplazamiento < 4; desplazamiento++) {
      const inicio = avanzar(carta.numero, -desplazamiento);
      const presentes = [0, 1, 2, 3].filter((i) => numeros.has(avanzar(inicio, i))).length;
      valor = Math.max(valor, presentes);
    }
  }
  return valor;
}

/** Carta que menos sirve; entre las que sirven igual, la que más puntos vale y no es comodín. */
function cartaParaBotar(vista: VistaPublica): Carta | undefined {
  const { mano, contrato } = vista;
  const minimo = Math.min(...mano.map((c) => utilidad(c, mano, contrato)));
  const candidatas = mano.filter((c) => utilidad(c, mano, contrato) === minimo);
  return [...candidatas].sort((a, b) => puntosDe(b) - puntosDe(a))[0] ?? mano[0];
}

/**
 * Jugador automático mínimo: entre rondas, el primero de la lista pide la siguiente. En su
 * turno roba del mazo (o del pozo si el mazo no alcanza), se baja con la bajada que ofrece la
 * vista, acomoda lo que cabe y bota la carta que menos le sirve.
 */
export function decidir(vista: VistaPublica): Accion | null {
  const { fase } = vista;
  if (fase.tipo === 'terminada') return null;
  if (fase.tipo === 'ronda_terminada') {
    return vista.jugadores[0]?.id === vista.jugadorId ? { tipo: 'siguiente_ronda' } : null;
  }
  if (vista.turnoDe !== vista.jugadorId) return null;
  if (vista.paso === 'robar') {
    return vista.puedeRobarMazo ? { tipo: 'robar_mazo' } : { tipo: 'robar_pozo' };
  }
  if (vista.bajada) return { tipo: 'bajarse', grupos: vista.bajada };
  const [acomodo] = vista.acomodos;
  if (acomodo) {
    return {
      tipo: 'acomodar',
      cartaId: acomodo.cartaId,
      juegoId: acomodo.juegoId,
      ...(acomodo.punta ? { punta: acomodo.punta } : {}),
    };
  }
  const carta = cartaParaBotar(vista);
  return carta ? { tipo: 'botar', cartaId: carta.id } : null;
}

/** Ids de los objetos con forma de carta que hay en cualquier parte de `valor`. */
export function cartasEn(valor: unknown): string[] {
  if (Array.isArray(valor)) return valor.flatMap(cartasEn);
  if (typeof valor !== 'object' || valor === null) return [];
  const campos = valor as Record<string, unknown>;
  const propia =
    typeof campos['id'] === 'string' && TIPOS_DE_CARTA.has(String(campos['tipo']))
      ? [campos['id']]
      : [];
  return [...propia, ...Object.values(campos).flatMap(cartasEn)];
}

/**
 * Cartas que un mensaje no debería mostrar: fuera de la mano propia, la carta de arriba del
 * pozo, los juegos de la mesa y las cartas que los eventos muestran a todos.
 */
export function cartasOcultasEn(evento: string, datos: unknown): string[] {
  if (evento === 'partida:vista') {
    return cartasEn({ ...(datos as VistaPublica), mano: [], pozo: null, juegos: [] });
  }
  if (evento === 'partida:eventos') {
    const { eventos } = datos as { eventos: readonly { tipo: string }[] };
    return cartasEn(eventos.filter((e) => !EVENTOS_CON_CARTAS_VISIBLES.has(e.tipo)));
  }
  return cartasEn(datos);
}

/**
 * Cartas del mazo según los jugadores: 108 hasta 4 y 162 con 5 o 6; sin comodines, 4 o 6 menos.
 */
export function totalCartas(jugadores: number, comodines = true): number {
  const total = jugadores <= 4 ? 108 : 162;
  if (comodines) return total;
  return total - (jugadores <= 4 ? 4 : 6);
}

/** Lo que una vista no debe mostrar: otro jugador, cantidades que no cuadran o versiones salteadas. */
export function problemasDeVista(jugador: JugadorDePrueba, vista: VistaPublica): string[] {
  const problemas: string[] = [];
  const prefijo = `${jugador.nombre}@${vista.version}`;
  if (vista.jugadorId !== jugador.jugadorId) {
    problemas.push(`${prefijo}: recibió la vista de ${vista.jugadorId}`);
  }
  const anterior = jugador.vista?.version;
  if (anterior !== undefined && vista.version !== anterior && vista.version !== anterior + 1) {
    problemas.push(`${prefijo}: llegó después de la versión ${anterior}`);
  }
  const propio = vista.jugadores.find((j) => j.id === jugador.jugadorId);
  if (propio?.cartas !== vista.mano.length) {
    problemas.push(`${prefijo}: su cantidad de cartas no coincide con su mano`);
  }
  const total =
    vista.jugadores.reduce((suma, j) => suma + j.cartas, 0) +
    vista.cartasMazo +
    vista.cartasPozo +
    vista.juegos.reduce((suma, j) => suma + j.cartas.length, 0);
  if (total !== totalCartas(vista.jugadores.length, !vista.contrato.larga)) {
    problemas.push(`${prefijo}: suma ${total} cartas`);
  }
  return problemas;
}

/** Parte de la vista que todos los jugadores deben ver igual. */
function publica(vista: VistaPublica): string {
  const { fase, ronda, jugadores, pozo, cartasMazo, cartasPozo, juegos, turnoDe, paso } = vista;
  const { resultados } = vista;
  return JSON.stringify({
    fase,
    ronda,
    jugadores,
    pozo,
    cartasMazo,
    cartasPozo,
    juegos,
    turnoDe,
    paso,
    resultados,
  });
}

/**
 * Manos que comparten cartas, vistas públicas distintas entre jugadores o una vista que nombra
 * una carta de otra mano, en la misma versión.
 */
export function diferenciasEntreJugadores(jugadores: readonly JugadorDePrueba[]): string[] {
  const problemas: string[] = [];
  const versiones = new Set(jugadores.flatMap((j) => [...j.manos.keys()]));
  for (const version of versiones) {
    const duenos = new Map<string, string>();
    const publicas = new Set<string>();
    for (const jugador of jugadores) {
      for (const id of jugador.manos.get(version) ?? []) {
        const otro = duenos.get(id);
        if (otro !== undefined) {
          problemas.push(`${jugador.nombre} y ${otro} tienen ${id} en la versión ${version}`);
        }
        duenos.set(id, jugador.nombre);
      }
      const vista = jugador.publicas.get(version);
      if (vista !== undefined) publicas.add(vista);
    }
    if (publicas.size > 1) problemas.push(`la mesa se ve distinta en la versión ${version}`);
    for (const jugador of jugadores) {
      const texto = jugador.textos.get(version);
      if (texto === undefined) continue;
      for (const [id, dueno] of duenos) {
        if (dueno !== jugador.nombre && texto.includes(`"${id}"`)) {
          problemas.push(`${jugador.nombre} ve ${id}, de ${dueno}, en la versión ${version}`);
        }
      }
    }
  }
  return problemas;
}

/**
 * Problemas acumulados, diferencias entre jugadores y que todos vean el mismo ganador, con
 * todas las rondas jugadas y menos puntos que nadie.
 */
export function problemasAlTerminar(mesa: Mesa): string[] {
  const problemas = [...mesa.problemas, ...diferenciasEntreJugadores(mesa.jugadores)];
  const ganadores = new Set(
    mesa.jugadores.map(({ vista }) =>
      vista?.fase.tipo === 'terminada' ? vista.fase.ganadorId : '',
    ),
  );
  const [ganadorId] = ganadores;
  if (ganadores.size !== 1 || !ganadorId) {
    problemas.push(`ganadores vistos: ${[...ganadores].join(', ')}`);
  }
  const vista = mesa.jugadores[0]?.vista;
  if (vista?.resultados.length !== RONDAS) {
    problemas.push(`se jugaron ${vista?.resultados.length ?? 0} rondas`);
  }
  const minimo = Math.min(...(vista?.jugadores.map((j) => j.puntos) ?? []));
  if (vista?.jugadores.find((j) => j.id === ganadorId)?.puntos !== minimo) {
    problemas.push('el ganador no es quien tiene menos puntos');
  }
  return problemas;
}

function escuchar(mesa: Mesa, jugador: JugadorDePrueba): void {
  jugador.cliente.onAny((evento: string, datos: unknown) => {
    for (const id of cartasOcultasEn(evento, datos)) {
      mesa.problemas.push(`${jugador.nombre}: ${evento} muestra la carta ${id}`);
    }
  });
  jugador.cliente.on('partida:eventos', ({ version, automatica }) => {
    if (automatica && !mesa.permitirAutomaticas) {
      mesa.problemas.push(`${jugador.nombre}: el servidor actuó solo en la versión ${version}`);
    }
  });
  jugador.cliente.on('partida:vista', (vista) => {
    mesa.problemas.push(...problemasDeVista(jugador, vista));
    jugador.manos.set(
      vista.version,
      vista.mano.map((c) => c.id),
    );
    jugador.publicas.set(vista.version, publica(vista));
    jugador.textos.set(
      vista.version,
      JSON.stringify({ ...vista, mano: [], acomodos: [], bajada: null }),
    );
    jugador.vista = vista;
    if (vista.fase.tipo === 'terminada') {
      mesa.terminados.add(jugador.jugadorId);
      if (mesa.terminados.size === mesa.jugadores.length) mesa.avisarFin();
    }
    actuar(mesa, jugador);
  });
}

/** Cuenta la acción; pausa la mesa si corresponde y, al superar el tope, la da por terminada. */
function aceptada(mesa: Mesa, descripcion: string): void {
  mesa.acciones++;
  mesa.historial.push(descripcion);
  if (mesa.historial.length > LARGO_HISTORIAL) mesa.historial.shift();
  if (mesa.pausa?.en === mesa.acciones) {
    mesa.automatica = false;
    mesa.pausa.avisar();
    mesa.pausa = null;
  }
  if (mesa.acciones <= TOPE_ACCIONES) return;
  mesa.automatica = false;
  mesa.problemas.push(
    `la partida superó ${TOPE_ACCIONES} acciones; últimas: ${mesa.historial.join(', ')}`,
  );
  mesa.avisarFin();
}

/** Si la mesa es automática, responde a la última vista del jugador una sola vez. */
export function actuar(mesa: Mesa, jugador: JugadorDePrueba): void {
  const vista = jugador.vista;
  if (!mesa.automatica || !vista || vista.version <= jugador.actuoEn) return;
  const accion = decidir(vista);
  if (!accion) return;
  jugador.actuoEn = vista.version;
  const envio = jugador.cliente
    .timeout(PLAZO_RESPUESTA_MS)
    .emitWithAck('partida:accion', { version: vista.version, accion })
    .then((respuesta) => {
      if (respuesta.ok) return aceptada(mesa, `${jugador.nombre} ${accion.tipo}@${vista.version}`);
      // Otro actuó antes, o la partida terminó con la acción de otro.
      if (respuesta.error === 'VERSION_DESACTUALIZADA' || respuesta.error === 'SIN_PARTIDA') return;
      mesa.problemas.push(`${jugador.nombre}: ${accion.tipo} rechazada con ${respuesta.error}`);
    })
    .catch((error: unknown) => {
      mesa.problemas.push(`${jugador.nombre}: ${accion.tipo} sin respuesta (${String(error)})`);
    });
  mesa.enCurso.add(envio);
  void envio.finally(() => mesa.enCurso.delete(envio));
}

/** Crea la sala con el primer nombre como anfitrión y une a los demás, cada uno con su conexión. */
export async function crearMesa(url: string, nombres: readonly string[]): Promise<Mesa> {
  let avisarFin = () => {};
  const terminada = new Promise<void>((resolve) => (avisarFin = resolve));
  const mesa: Mesa = {
    url,
    codigo: '',
    jugadores: [],
    problemas: [],
    acciones: 0,
    historial: [],
    automatica: false,
    permitirAutomaticas: false,
    pausa: null,
    enCurso: new Set(),
    terminados: new Set(),
    terminada,
    avisarFin,
  };
  for (const nombre of nombres) {
    const cliente = await conectar(url);
    const respuesta =
      mesa.codigo === ''
        ? await cliente.emitWithAck('sala:crear', { nombre })
        : await cliente.emitWithAck('sala:unirse', { codigo: mesa.codigo, nombre });
    if (!respuesta.ok) throw new Error(`${nombre}: ${respuesta.error}`);
    mesa.codigo = respuesta.codigo;
    const jugador: JugadorDePrueba = {
      nombre,
      jugadorId: respuesta.jugadorId,
      token: respuesta.token,
      cliente,
      vista: undefined,
      manos: new Map(),
      publicas: new Map(),
      textos: new Map(),
      actuoEn: -1,
    };
    escuchar(mesa, jugador);
    mesa.jugadores.push(jugador);
  }
  return mesa;
}

/** Espera a que el jugador tenga una vista con al menos esa versión. */
export function vistaDesde(jugador: JugadorDePrueba, version: number): Promise<VistaPublica> {
  return new Promise((resolve) => {
    const revisar = () => {
      if (!jugador.vista || jugador.vista.version < version) return;
      jugador.cliente.off('partida:vista', revisar);
      resolve(jugador.vista);
    };
    jugador.cliente.on('partida:vista', revisar);
    revisar();
  });
}

/** El anfitrión inicia la partida; espera la primera vista de todos. */
export async function empezar(mesa: Mesa): Promise<void> {
  const [anfitrion] = mesa.jugadores;
  if (!anfitrion) throw new Error('Mesa vacía');
  const respuesta = await anfitrion.cliente.emitWithAck('partida:iniciar');
  if (!respuesta.ok) throw new Error(respuesta.error);
  await Promise.all(mesa.jugadores.map((j) => vistaDesde(j, 0)));
}

/** Jugador que tiene el turno según su última vista. */
export function enTurno(mesa: Mesa): JugadorDePrueba {
  const jugador = mesa.jugadores.find((j) => j.vista?.turnoDe === j.jugadorId);
  if (!jugador) throw new Error('Nadie tiene el turno');
  return jugador;
}

/**
 * Juega solo hasta que la partida termine, se supere el tope o venza el plazo, y espera las
 * respuestas pendientes. Lo que falle queda en `mesa.problemas`.
 */
export async function jugar(mesa: Mesa): Promise<void> {
  reanudar(mesa);
  let plazo: ReturnType<typeof setTimeout> | undefined;
  const vencido = new Promise<void>((resolve) => {
    plazo = setTimeout(() => {
      mesa.automatica = false;
      mesa.problemas.push(
        `la partida no terminó en ${PLAZO_PARTIDA_MS} ms; últimas: ${mesa.historial.join(', ')}`,
      );
      resolve();
    }, PLAZO_PARTIDA_MS);
  });
  await Promise.race([mesa.terminada, vencido]);
  clearTimeout(plazo);
  await Promise.all(mesa.enCurso);
}

/** Deja de jugar justo cuando el servidor acepta esa cantidad de acciones. */
export function pausarTras(mesa: Mesa, acciones: number): Promise<void> {
  return new Promise((avisar) => (mesa.pausa = { en: acciones, avisar }));
}

/**
 * Espera a que lleguen las respuestas y las vistas pendientes: ida y vuelta con un evento
 * desconocido, que el servidor responde después de lo ya enviado.
 */
export async function sincronizar(mesa: Mesa): Promise<void> {
  await Promise.all(mesa.enCurso);
  for (const { cliente } of mesa.jugadores) {
    await (cliente as unknown as Socket).emitWithAck('sincronizar');
  }
}

/** Vuelve al juego automático. */
export function reanudar(mesa: Mesa): void {
  mesa.automatica = true;
  for (const jugador of mesa.jugadores) actuar(mesa, jugador);
}

/**
 * Cierra la conexión del jugador y, cuando se cumple `salida` (el aviso de que el servidor la
 * procesó) y pasan `esperaMs`, vuelve a entrar con su token en una conexión nueva.
 */
export async function reconectar(
  mesa: Mesa,
  jugador: JugadorDePrueba,
  salida: Promise<unknown>,
  esperaMs: number,
): Promise<VistaPublica> {
  jugador.cliente.disconnect();
  await salida;
  await new Promise((resolve) => setTimeout(resolve, esperaMs));
  const anterior = jugador.vista?.version ?? 0;
  jugador.cliente = await conectar(mesa.url);
  jugador.vista = undefined;
  escuchar(mesa, jugador);
  const respuesta = await jugador.cliente.emitWithAck('sala:reconectar', {
    codigo: mesa.codigo,
    token: jugador.token,
  });
  if (!respuesta.ok) throw new Error(`${jugador.nombre}: ${respuesta.error}`);
  return vistaDesde(jugador, anterior);
}

export function cerrarMesa(mesa: Mesa): void {
  for (const { cliente } of mesa.jugadores) cliente.disconnect();
}
