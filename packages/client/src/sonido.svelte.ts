import type { Evento, VistaPublica } from '@cacarioca/shared';
import type { Lote, Oyente } from './partida.svelte.js';

const CLAVE = 'cacarioca:silencio';
const CLAVE_VOLUMEN = 'cacarioca:volumen';

/** Volumen con que los sonidos suenan a su `pico`. */
export const VOLUMEN_INICIAL = 0.7;

export type NombreSonido = 'turno' | 'turnoRival' | 'jugar' | 'robar' | 'ganador';

/** Nota de uno o dos senos: inicio y duración en segundos. */
interface Nota {
  inicio: number;
  f1: number;
  f2?: number;
  duracion: number;
}

/**
 * Notas de cada sonido. Sin `caida`, cada nota tiene su propia envolvente hasta `pico`; con
 * `caida`, todas comparten una que parte en `pico` y se apaga en esos segundos.
 */
const SONIDOS: Record<NombreSonido, { pico: number; caida?: number; notas: Nota[] }> = {
  turno: {
    pico: 0.35,
    caida: 0.7,
    notas: [
      { inicio: 0, f1: 523.25, duracion: 0.5 },
      { inicio: 0.18, f1: 783.99, duracion: 0.5 },
    ],
  },
  turnoRival: { pico: 0.09, notas: [{ inicio: 0, f1: 261.63, duracion: 0.16 }] },
  jugar: { pico: 0.1, notas: [{ inicio: 0, f1: 330, f2: 495, duracion: 0.09 }] },
  robar: {
    pico: 0.08,
    notas: [
      { inicio: 0, f1: 277.18, f2: 415.3, duracion: 0.07 },
      { inicio: 0.08, f1: 277.18, f2: 415.3, duracion: 0.07 },
    ],
  },
  ganador: {
    pico: 0.13,
    notas: [
      { inicio: 0, f1: 523.25, f2: 659.25, duracion: 0.14 },
      { inicio: 0.12, f1: 659.25, f2: 784, duracion: 0.14 },
      { inicio: 0.24, f1: 784, f2: 1046.5, duracion: 0.14 },
      { inicio: 0.36, f1: 1046.5, f2: 1318.51, duracion: 0.45 },
    ],
  },
};

/** De mayor a menor prioridad: en cada lote suena solo el primero que aparezca. */
const PRIORIDAD: NombreSonido[] = ['ganador', 'jugar', 'robar'];

/** Sonido de cada evento; los que no suenan dan `null`. */
export function sonidoDe(evento: Evento): NombreSonido | null {
  switch (evento.tipo) {
    case 'fin_ronda':
    case 'fin_partida':
      return 'ganador';
    case 'bajo':
    case 'acomodo':
    case 'boto':
      return 'jugar';
    case 'robo_mazo':
    case 'robo_pozo':
      return 'robar';
    case 'rebarajado':
    case 'nueva_ronda':
    case 'turno':
      return null;
  }
}

/** Id de quien tiene el turno; `null` si la ronda terminó. */
function turnoDe(vista: VistaPublica | null): string | null {
  if (vista === null || vista.fase.tipo !== 'jugando') return null;
  return vista.turnoDe;
}

const esMiTurno = (vista: VistaPublica | null) =>
  vista !== null && turnoDe(vista) === vista.jugadorId;

function leerSilencio(): boolean {
  try {
    return localStorage.getItem(CLAVE) === '1';
  } catch {
    return false;
  }
}

function leerVolumen(): number {
  try {
    const guardado = Number(localStorage.getItem(CLAVE_VOLUMEN) ?? Number.NaN);
    return guardado >= 0 && guardado <= 1 ? guardado : VOLUMEN_INICIAL;
  } catch {
    return VOLUMEN_INICIAL;
  }
}

/**
 * Reproduce las notas con Web Audio, escaladas por el volumen; sin soporte o con el audio
 * bloqueado no suena nada.
 */
export function crearReproductor(): (nombre: NombreSonido, volumen?: number) => void {
  let contexto: AudioContext | null = null;
  return (nombre, volumen = VOLUMEN_INICIAL) => {
    if (volumen <= 0) return;
    try {
      contexto ??= new AudioContext();
      // Un contexto suspendido no avanza: las notas sonarían tarde al reanudarse.
      if (contexto.state !== 'running') {
        void contexto.resume();
        return;
      }
      const { pico: picoBase, caida, notas } = SONIDOS[nombre];
      const pico = (picoBase * volumen) / VOLUMEN_INICIAL;
      const ahora = contexto.currentTime;
      let compartida: GainNode | null = null;
      if (caida !== undefined) {
        compartida = contexto.createGain();
        compartida.gain.setValueAtTime(pico, ahora);
        compartida.gain.exponentialRampToValueAtTime(0.001, ahora + caida);
        compartida.connect(contexto.destination);
      }
      for (const { inicio, f1, f2, duracion } of notas) {
        const t = ahora + inicio;
        let ganancia = compartida;
        if (!ganancia) {
          ganancia = contexto.createGain();
          ganancia.gain.setValueAtTime(0.0001, t);
          ganancia.gain.exponentialRampToValueAtTime(pico, t + 0.01);
          ganancia.gain.exponentialRampToValueAtTime(0.0001, t + duracion);
          ganancia.connect(contexto.destination);
        }
        for (const frecuencia of f2 === undefined ? [f1] : [f1, f2]) {
          const oscilador = contexto.createOscillator();
          oscilador.type = 'sine';
          oscilador.frequency.setValueAtTime(frecuencia, t);
          oscilador.connect(ganancia);
          oscilador.start(t);
          oscilador.stop(t + duracion + (compartida ? 0 : 0.02));
        }
      }
    } catch {
      // Sin Web Audio la partida sigue sin sonido.
    }
  };
}

/** El sonido de mayor prioridad entre los eventos del lote. */
export function sonidoDeLote(eventos: readonly Evento[]): NombreSonido | null {
  const nombres = eventos.map(sonidoDe);
  return PRIORIDAD.find((nombre) => nombres.includes(nombre)) ?? null;
}

/**
 * Sonidos de la partida: uno por lote al empezar a reproducirlo, el aviso cuando pasa a ser el
 * turno del jugador y un tic cuando pasa a un rival. El silencio y el volumen se recuerdan entre
 * visitas.
 */
export class EstadoSonido implements Oyente {
  silenciado = $state(leerSilencio());
  volumen = $state(leerVolumen());
  #tocar: (nombre: NombreSonido, volumen: number) => void;
  #oculta: () => boolean;

  constructor(
    tocar: (nombre: NombreSonido, volumen: number) => void = crearReproductor(),
    oculta: () => boolean = () => document.visibilityState === 'hidden',
  ) {
    this.#tocar = tocar;
    this.#oculta = oculta;
  }

  alternar(): void {
    this.#silenciar(!this.silenciado);
    if (!this.silenciado) this.#tocar('jugar', this.volumen);
  }

  /** Guarda el volumen, quita el silencio y toca el aviso de turno como prueba. */
  cambiarVolumen(volumen: number): void {
    this.volumen = Math.min(1, Math.max(0, volumen));
    try {
      localStorage.setItem(CLAVE_VOLUMEN, String(this.volumen));
    } catch {
      // Sin almacenamiento, el volumen dura mientras la página siga abierta.
    }
    if (this.silenciado) this.#silenciar(false);
    this.#tocar('turno', this.volumen);
  }

  alEmpezar(lote: Lote): void {
    if (this.silenciado || this.#oculta()) return;
    const nombre = sonidoDeLote(lote.eventos);
    if (nombre) this.#tocar(nombre, this.volumen);
  }

  alAplicar(anterior: VistaPublica | null, vista: VistaPublica): void {
    if (this.silenciado) return;
    if (!esMiTurno(anterior) && esMiTurno(vista)) {
      this.#tocar('turno', this.volumen);
      return;
    }
    const rival = turnoDe(vista);
    if (rival !== null && rival !== vista.jugadorId && rival !== turnoDe(anterior)) {
      if (!this.#oculta()) this.#tocar('turnoRival', this.volumen);
    }
  }

  #silenciar(silenciado: boolean): void {
    this.silenciado = silenciado;
    try {
      if (silenciado) localStorage.setItem(CLAVE, '1');
      else localStorage.removeItem(CLAVE);
    } catch {
      // Sin almacenamiento, el silencio dura mientras la página siga abierta.
    }
  }
}
