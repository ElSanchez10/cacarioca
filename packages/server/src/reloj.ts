/** Fuente de tiempo y temporizadores; las pruebas usan uno que avanza a mano. */
export interface Reloj {
  ahora(): number;
  /** Ejecuta `accion` cuando pasan `ms` milisegundos; la función devuelta la cancela. */
  programar(ms: number, accion: () => void): () => void;
}

/** Sus temporizadores no mantienen vivo el proceso por sí solos. */
export const relojReal: Reloj = {
  ahora: () => Date.now(),
  programar(ms, accion) {
    const temporizador = setTimeout(accion, ms);
    temporizador.unref();
    return () => clearTimeout(temporizador);
  },
};

/** Temporizadores con nombre: armar uno con un nombre en uso reemplaza al anterior. */
export function crearAlarmas(reloj: Reloj) {
  const alarmas = new Map<string, { vence: number; cancelar: () => void }>();

  function cancelar(nombre: string): void {
    alarmas.get(nombre)?.cancelar();
    alarmas.delete(nombre);
  }

  return {
    armar(nombre: string, ms: number, accion: () => void): void {
      cancelar(nombre);
      const cancelarProgramada = reloj.programar(ms, () => {
        alarmas.delete(nombre);
        accion();
      });
      alarmas.set(nombre, { vence: reloj.ahora() + ms, cancelar: cancelarProgramada });
    },

    cancelar,

    /** Cancela las alarmas cuyo nombre empieza con `prefijo`. */
    cancelarPrefijo(prefijo: string): void {
      for (const nombre of [...alarmas.keys()]) {
        if (nombre.startsWith(prefijo)) cancelar(nombre);
      }
    },

    /** Milisegundos que faltan; `undefined` si la alarma no está armada. */
    restante(nombre: string): number | undefined {
      const alarma = alarmas.get(nombre);
      return alarma && Math.max(0, alarma.vence - reloj.ahora());
    },
  };
}
