import { ALFABETO_CODIGO, MAXIMO_JUGADORES, OPCIONES_SALA_POR_DEFECTO } from '@cacarioca/shared';
import { describe, expect, it } from 'vitest';
import { aUnPasoDeCerrarRonda, aUnPasoDelFinal } from './partida.prueba.js';
import {
  crearRegistroSalas,
  MENSAJES_GUARDADOS,
  vistaSala,
  type RegistroSalas,
  type Sala,
} from './registro.js';

/** Termina la partida en curso con `ganadorId` como ganador. */
function terminarPartida(registro: RegistroSalas, sala: Sala, ganadorId: string): void {
  const { estado, accion } = aUnPasoDelFinal(sala.partida!, ganadorId);
  sala.partida = estado;
  const resultado = registro.aplicarAccion(sala.codigo, ganadorId, estado.version, accion);
  if (!resultado.ok || resultado.estado.fase.tipo !== 'terminada') {
    throw new Error('La partida no terminó');
  }
}

describe('registro de salas', () => {
  it('genera códigos de 5 caracteres del alfabeto sin ambiguos', () => {
    const registro = crearRegistroSalas();

    for (let i = 0; i < 200; i++) {
      const { sala } = registro.crear(`j${i}`);
      expect(sala.codigo).toMatch(/^[A-HJ-NP-Z2-9]{5}$/);
    }
    expect(ALFABETO_CODIGO).not.toMatch(/[01IO]/);
  });

  it('genera otro código si el sorteado ya existe', () => {
    const sorteos = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1];
    const registro = crearRegistroSalas(() => sorteos.shift() ?? 0);

    const primera = registro.crear('Ana').sala;
    const segunda = registro.crear('Beto').sala;

    expect(primera.codigo).toBe('AAAAA');
    expect(segunda.codigo).toBe('BBBBB');
  });

  it('entrega a cada jugador un id y un token distintos', () => {
    const registro = crearRegistroSalas();
    const { sala, jugador } = registro.crear('Ana');
    const otro = registro.unirse(sala.codigo, 'Beto');

    expect(otro.ok).toBe(true);
    if (!otro.ok) return;
    const valores = [jugador.id, jugador.token, otro.jugador.id, otro.jugador.token];
    expect(new Set(valores).size).toBe(4);
  });

  it('rechaza unirse a una sala inexistente, llena o con un nombre usado', () => {
    const registro = crearRegistroSalas();
    const { sala } = registro.crear('Ana');

    expect(registro.unirse('ZZZZZ', 'Beto')).toEqual({ ok: false, error: 'SALA_NO_EXISTE' });
    expect(registro.unirse(sala.codigo, 'ANA')).toEqual({ ok: false, error: 'NOMBRE_EN_USO' });
    for (let i = 1; i < MAXIMO_JUGADORES; i++) registro.unirse(sala.codigo, `j${i}`);
    expect(sala.jugadores).toHaveLength(MAXIMO_JUGADORES);
    expect(registro.unirse(sala.codigo, 'Beto')).toEqual({ ok: false, error: 'SALA_LLENA' });
  });

  it('pasa el anfitrión al siguiente en orden de entrada y elimina la sala vacía', () => {
    const registro = crearRegistroSalas();
    const { sala, jugador: ana } = registro.crear('Ana');
    const beto = registro.unirse(sala.codigo, 'Beto');
    const caro = registro.unirse(sala.codigo, 'Caro');
    if (!beto.ok || !caro.ok) throw new Error('no se pudo unir');

    const restante = registro.salir(sala.codigo, ana.id);
    expect(restante && vistaSala(restante)).toEqual({
      codigo: sala.codigo,
      anfitrionId: beto.jugador.id,
      enPartida: false,
      opciones: OPCIONES_SALA_POR_DEFECTO,
      revancha: null,
      jugadores: [
        { id: beto.jugador.id, nombre: 'Beto', conectado: true },
        { id: caro.jugador.id, nombre: 'Caro', conectado: true },
      ],
    });

    expect(registro.salir(sala.codigo, beto.jugador.id)).toBeDefined();
    expect(registro.salir(sala.codigo, caro.jugador.id)).toBeUndefined();
    expect(registro.cantidad()).toBe(0);
    expect(registro.unirse(sala.codigo, 'Dani')).toEqual({ ok: false, error: 'SALA_NO_EXISTE' });
  });

  it('la vista de la sala no incluye tokens', () => {
    const registro = crearRegistroSalas();
    const { sala, jugador } = registro.crear('Ana');

    expect(vistaSala(sala)).toEqual({
      codigo: sala.codigo,
      anfitrionId: jugador.id,
      enPartida: false,
      opciones: OPCIONES_SALA_POR_DEFECTO,
      revancha: null,
      jugadores: [{ id: jugador.id, nombre: 'Ana', conectado: true }],
    });
  });

  it('desconectar conserva el asiento y reconectar con el token lo recupera', () => {
    const registro = crearRegistroSalas();
    const { sala, jugador: ana } = registro.crear('Ana');
    const beto = registro.unirse(sala.codigo, 'Beto');
    if (!beto.ok) throw new Error(beto.error);

    expect(registro.desconectar(sala.codigo, beto.jugador.id)).toBe(sala);
    expect(vistaSala(sala).jugadores).toEqual([
      { id: ana.id, nombre: 'Ana', conectado: true },
      { id: beto.jugador.id, nombre: 'Beto', conectado: false },
    ]);

    const vuelta = registro.reconectar(sala.codigo, beto.jugador.token);

    expect(vuelta).toEqual({ ok: true, sala, jugador: beto.jugador });
    expect(beto.jugador.conectado).toBe(true);
    expect(registro.desconectar(sala.codigo, 'otro')).toBeUndefined();
    expect(registro.desconectar('ZZZZZ', ana.id)).toBeUndefined();
  });

  it('reconectar con un token ajeno a la sala responde SESION_INVALIDA', () => {
    const registro = crearRegistroSalas();
    const { sala, jugador: ana } = registro.crear('Ana');
    const otra = registro.crear('Beto');

    expect(registro.reconectar(sala.codigo, otra.jugador.token)).toEqual({
      ok: false,
      error: 'SESION_INVALIDA',
    });
    expect(registro.reconectar(sala.codigo, ana.id)).toEqual({
      ok: false,
      error: 'SESION_INVALIDA',
    });
    expect(registro.reconectar('ZZZZZ', ana.token)).toEqual({ ok: false, error: 'SALA_NO_EXISTE' });
  });

  it('eliminar quita la sala', () => {
    const registro = crearRegistroSalas();
    const { sala } = registro.crear('Ana');
    registro.crear('Beto');

    registro.eliminar(sala.codigo);

    expect(registro.obtener(sala.codigo)).toBeUndefined();
    expect(registro.cantidad()).toBe(1);
  });

  describe('partida', () => {
    function salaDeDos() {
      const registro = crearRegistroSalas();
      const { sala, jugador: ana } = registro.crear('Ana');
      const beto = registro.unirse(sala.codigo, 'Beto');
      if (!beto.ok) throw new Error(beto.error);
      return { registro, sala, ana, beto: beto.jugador };
    }

    it('solo el anfitrión inicia, con 2 jugadores o más y sin otra partida en curso', () => {
      const registro = crearRegistroSalas();
      const { sala, jugador: ana } = registro.crear('Ana');
      expect(registro.iniciarPartida(sala.codigo, ana.id, 's')).toEqual({
        ok: false,
        error: 'JUGADORES_INSUFICIENTES',
      });
      const beto = registro.unirse(sala.codigo, 'Beto');
      if (!beto.ok) throw new Error(beto.error);
      expect(registro.iniciarPartida(sala.codigo, beto.jugador.id, 's')).toEqual({
        ok: false,
        error: 'SOLO_ANFITRION',
      });

      const inicio = registro.iniciarPartida(sala.codigo, ana.id, 's');

      expect(inicio.ok).toBe(true);
      expect(sala.partida?.jugadores.map((j) => j.id)).toEqual([beto.jugador.id, ana.id]);
      expect(vistaSala(sala).enPartida).toBe(true);
      expect(registro.iniciarPartida(sala.codigo, ana.id, 's')).toEqual({
        ok: false,
        error: 'PARTIDA_EN_CURSO',
      });
      expect(registro.unirse(sala.codigo, 'Caro')).toEqual({
        ok: false,
        error: 'PARTIDA_EN_CURSO',
      });
    });

    it('reparte según la semilla', () => {
      const [uno, otro, distinto] = [salaDeDos(), salaDeDos(), salaDeDos()];
      uno.registro.iniciarPartida(uno.sala.codigo, uno.ana.id, 'igual');
      otro.registro.iniciarPartida(otro.sala.codigo, otro.ana.id, 'igual');
      distinto.registro.iniciarPartida(distinto.sala.codigo, distinto.ana.id, 'otra');

      const manos = (sala: typeof uno.sala) => sala.partida?.jugadores.map((j) => j.mano);
      expect(manos(uno.sala)).toEqual(manos(otro.sala));
      expect(manos(uno.sala)).not.toEqual(manos(distinto.sala));
    });

    it('aplica la acción solo con la versión actual', () => {
      const { registro, sala, ana } = salaDeDos();
      registro.iniciarPartida(sala.codigo, ana.id, 's');
      const partida = sala.partida!;
      const actor = partida.jugadores[partida.turno]!.id;

      expect(
        registro.aplicarAccion(sala.codigo, actor, partida.version + 1, { tipo: 'robar_mazo' }),
      ).toEqual({ ok: false, error: 'VERSION_DESACTUALIZADA' });
      const resultado = registro.aplicarAccion(sala.codigo, actor, partida.version, {
        tipo: 'robar_mazo',
      });

      expect(resultado.ok).toBe(true);
      expect(sala.partida?.version).toBe(partida.version + 1);
    });

    it('un error del motor no cambia la partida', () => {
      const { registro, sala, ana } = salaDeDos();
      registro.iniciarPartida(sala.codigo, ana.id, 's');
      const partida = sala.partida!;
      const fuera = partida.jugadores.find((_, i) => i !== partida.turno)!.id;

      expect(
        registro.aplicarAccion(sala.codigo, fuera, partida.version, { tipo: 'robar_mazo' }),
      ).toEqual({ ok: false, error: 'NO_ES_TU_TURNO' });
      expect(sala.partida).toBe(partida);
    });

    it('sin partida responde SIN_PARTIDA', () => {
      const { registro, sala, ana } = salaDeDos();

      expect(registro.aplicarAccion(sala.codigo, ana.id, 0, { tipo: 'robar_mazo' })).toEqual({
        ok: false,
        error: 'SIN_PARTIDA',
      });
    });

    it('al cerrar una ronda que no es la última la partida sigue en la sala', () => {
      const { registro, sala, ana } = salaDeDos();
      registro.iniciarPartida(sala.codigo, ana.id, 's');
      const { estado, accion } = aUnPasoDeCerrarRonda(sala.partida!, ana.id);
      sala.partida = estado;

      const resultado = registro.aplicarAccion(sala.codigo, ana.id, estado.version, accion);

      expect(resultado.ok && resultado.estado.fase).toEqual({
        tipo: 'ronda_terminada',
        ganadorId: ana.id,
      });
      expect(sala.partida?.fase.tipo).toBe('ronda_terminada');
      expect(vistaSala(sala)).toMatchObject({ enPartida: true, revancha: null });
    });

    it('al terminar la partida la sala vuelve a la espera y devuelve el estado final', () => {
      const { registro, sala, ana } = salaDeDos();
      registro.iniciarPartida(sala.codigo, ana.id, 's');
      const { estado, accion } = aUnPasoDelFinal(sala.partida!, ana.id);
      sala.partida = estado;

      const resultado = registro.aplicarAccion(sala.codigo, ana.id, estado.version, accion);

      expect(resultado.ok && resultado.estado.fase).toEqual({
        tipo: 'terminada',
        ganadorId: ana.id,
      });
      expect(sala.partida).toBeNull();
      expect(vistaSala(sala)).toMatchObject({ enPartida: false, revancha: [] });
    });

    it('si un jugador sale, la partida se cancela', () => {
      const { registro, sala, ana, beto } = salaDeDos();
      registro.iniciarPartida(sala.codigo, ana.id, 's');

      registro.salir(sala.codigo, beto.id);

      expect(sala.partida).toBeNull();
    });
  });

  describe('opciones, expulsión y revancha', () => {
    function salaDeTres() {
      const registro = crearRegistroSalas();
      const { sala, jugador: ana } = registro.crear('Ana');
      const beto = registro.unirse(sala.codigo, 'Beto');
      const caro = registro.unirse(sala.codigo, 'Caro');
      if (!beto.ok || !caro.ok) throw new Error('no se pudo unir');
      return { registro, sala, ana, beto: beto.jugador, caro: caro.jugador };
    }

    function orden(sala: Sala): string[] {
      return sala.partida!.jugadores.map((j) => j.nombre);
    }

    it('solo el anfitrión cambia las opciones, en la sala de espera', () => {
      const { registro, sala, ana, beto } = salaDeTres();
      const opciones = { segundosTurno: 60, tresEscalas: true } as const;

      expect(vistaSala(sala).opciones).toEqual(OPCIONES_SALA_POR_DEFECTO);
      expect(registro.cambiarOpciones(sala.codigo, beto.id, opciones)).toEqual({
        ok: false,
        error: 'SOLO_ANFITRION',
      });
      expect(registro.cambiarOpciones('ZZZZZ', ana.id, opciones)).toEqual({
        ok: false,
        error: 'SALA_NO_EXISTE',
      });
      expect(registro.cambiarOpciones(sala.codigo, ana.id, opciones)).toEqual({ ok: true, sala });
      expect(vistaSala(sala).opciones).toEqual(opciones);

      registro.iniciarPartida(sala.codigo, ana.id, 's');

      expect(registro.cambiarOpciones(sala.codigo, ana.id, OPCIONES_SALA_POR_DEFECTO)).toEqual({
        ok: false,
        error: 'PARTIDA_EN_CURSO',
      });
      expect(vistaSala(sala).opciones).toEqual(opciones);
    });

    it('el anfitrión expulsa a otro jugador de la sala de espera, pero no a sí mismo', () => {
      const { registro, sala, ana, beto, caro } = salaDeTres();

      expect(registro.expulsar(sala.codigo, beto.id, caro.id)).toEqual({
        ok: false,
        error: 'SOLO_ANFITRION',
      });
      expect(registro.expulsar(sala.codigo, ana.id, ana.id)).toEqual({
        ok: false,
        error: 'NO_PUEDES_EXPULSARTE',
      });
      expect(registro.expulsar(sala.codigo, ana.id, 'otro')).toEqual({
        ok: false,
        error: 'JUGADOR_NO_ESTA',
      });
      expect(registro.expulsar(sala.codigo, ana.id, beto.id)).toEqual({ ok: true, sala });
      expect(sala.jugadores.map((j) => j.nombre)).toEqual(['Ana', 'Caro']);
      expect(registro.reconectar(sala.codigo, beto.token)).toEqual({
        ok: false,
        error: 'SESION_INVALIDA',
      });

      registro.iniciarPartida(sala.codigo, ana.id, 's');

      expect(registro.expulsar(sala.codigo, ana.id, caro.id)).toEqual({
        ok: false,
        error: 'PARTIDA_EN_CURSO',
      });
      expect(sala.jugadores).toHaveLength(2);
    });

    it('sin una ronda terminada no hay revancha', () => {
      const { registro, sala, ana } = salaDeTres();

      expect(vistaSala(sala).revancha).toBeNull();
      expect(registro.aceptarRevancha(sala.codigo, ana.id, 's')).toEqual({
        ok: false,
        error: 'SIN_REVANCHA',
      });
      expect(registro.aceptarRevancha(sala.codigo, 'otro', 's')).toEqual({
        ok: false,
        error: 'NO_ESTAS_EN_SALA',
      });
      registro.iniciarPartida(sala.codigo, ana.id, 's');
      expect(registro.aceptarRevancha(sala.codigo, ana.id, 's')).toEqual({
        ok: false,
        error: 'PARTIDA_EN_CURSO',
      });
      expect(registro.aceptarRevancha('ZZZZZ', ana.id, 's')).toEqual({
        ok: false,
        error: 'SALA_NO_EXISTE',
      });
    });

    it('la primera ronda la empieza quien sigue al anfitrión', () => {
      const { registro, sala, ana } = salaDeTres();
      registro.iniciarPartida(sala.codigo, ana.id, 's');
      expect(orden(sala)).toEqual(['Beto', 'Caro', 'Ana']);
      expect(sala.partida?.turno).toBe(0);
    });

    it('sin la ronda de 3 escalas, la partida empieza con 8 rondas', () => {
      const { registro, sala, ana } = salaDeTres();
      registro.cambiarOpciones(sala.codigo, ana.id, { segundosTurno: 0, tresEscalas: false });

      registro.iniciarPartida(sala.codigo, ana.id, 's');

      expect(sala.partida?.contratos).toHaveLength(8);
    });

    it('la revancha empieza cuando aceptan todos, con las mismas opciones y por quien sigue al ganador', () => {
      const { registro, sala, ana, beto, caro } = salaDeTres();
      const opciones = { segundosTurno: 15, tresEscalas: true } as const;
      registro.cambiarOpciones(sala.codigo, ana.id, opciones);
      registro.iniciarPartida(sala.codigo, ana.id, 's');
      terminarPartida(registro, sala, beto.id);

      expect(vistaSala(sala).revancha).toEqual([]);
      expect(registro.aceptarRevancha(sala.codigo, ana.id, 's')).toEqual({
        ok: true,
        sala,
        estado: null,
      });
      registro.aceptarRevancha(sala.codigo, ana.id, 's');
      registro.aceptarRevancha(sala.codigo, caro.id, 's');
      expect(vistaSala(sala).revancha).toEqual([ana.id, caro.id]);
      expect(sala.partida).toBeNull();

      const resultado = registro.aceptarRevancha(sala.codigo, beto.id, 's');

      expect(resultado.ok && resultado.estado).toBe(sala.partida);
      expect(orden(sala)).toEqual(['Caro', 'Ana', 'Beto']);
      expect(sala.partida?.turno).toBe(0);
      expect(vistaSala(sala)).toMatchObject({ enPartida: true, revancha: null, opciones });
    });

    it('iniciar después de una partida también empieza por quien sigue al ganador', () => {
      const { registro, sala, ana, beto } = salaDeTres();
      registro.iniciarPartida(sala.codigo, ana.id, 's');
      terminarPartida(registro, sala, ana.id);

      registro.iniciarPartida(sala.codigo, ana.id, 's');
      expect(orden(sala)).toEqual(['Beto', 'Caro', 'Ana']);

      terminarPartida(registro, sala, beto.id);
      registro.salir(sala.codigo, beto.id);
      registro.iniciarPartida(sala.codigo, ana.id, 's');
      expect(orden(sala)).toEqual(['Caro', 'Ana']);
    });

    it('si alguien entra, sale o es expulsado, hay que volver a aceptar la revancha', () => {
      const { registro, sala, ana, beto, caro } = salaDeTres();
      registro.iniciarPartida(sala.codigo, ana.id, 's');
      terminarPartida(registro, sala, ana.id);

      registro.aceptarRevancha(sala.codigo, beto.id, 's');
      const dani = registro.unirse(sala.codigo, 'Dani');
      if (!dani.ok) throw new Error(dani.error);
      expect(vistaSala(sala).revancha).toEqual([]);

      registro.aceptarRevancha(sala.codigo, beto.id, 's');
      registro.expulsar(sala.codigo, ana.id, dani.jugador.id);
      expect(vistaSala(sala).revancha).toEqual([]);

      registro.aceptarRevancha(sala.codigo, beto.id, 's');
      registro.salir(sala.codigo, caro.id);
      expect(vistaSala(sala).revancha).toEqual([]);

      registro.aceptarRevancha(sala.codigo, ana.id, 's');
      const resultado = registro.aceptarRevancha(sala.codigo, beto.id, 's');
      expect(resultado.ok && resultado.estado).not.toBeNull();
    });

    it('quien está desconectado también tiene que aceptar la revancha', () => {
      const { registro, sala, ana, beto, caro } = salaDeTres();
      registro.iniciarPartida(sala.codigo, ana.id, 's');
      terminarPartida(registro, sala, ana.id);
      registro.desconectar(sala.codigo, caro.id);

      registro.aceptarRevancha(sala.codigo, ana.id, 's');
      const sinCaro = registro.aceptarRevancha(sala.codigo, beto.id, 's');
      expect(sinCaro.ok && sinCaro.estado).toBeNull();

      registro.expulsar(sala.codigo, ana.id, caro.id);
      registro.aceptarRevancha(sala.codigo, ana.id, 's');
      const resultado = registro.aceptarRevancha(sala.codigo, beto.id, 's');
      expect(resultado.ok && resultado.estado).not.toBeNull();
    });

    it('un jugador solo en la sala no empieza la revancha', () => {
      const { registro, sala, ana, beto, caro } = salaDeTres();
      registro.iniciarPartida(sala.codigo, ana.id, 's');
      terminarPartida(registro, sala, ana.id);
      registro.salir(sala.codigo, beto.id);
      registro.salir(sala.codigo, caro.id);

      expect(registro.aceptarRevancha(sala.codigo, ana.id, 's')).toEqual({
        ok: true,
        sala,
        estado: null,
      });
      expect(sala.partida).toBeNull();
    });
  });

  describe('chat', () => {
    it('guarda cada mensaje con el nombre del autor y un id creciente', () => {
      const registro = crearRegistroSalas();
      const { sala, jugador: ana } = registro.crear('Ana');
      const beto = registro.unirse(sala.codigo, 'Beto');
      if (!beto.ok) throw new Error(beto.error);

      const primero = registro.enviarMensaje(sala.codigo, ana.id, 'hola', 0);
      const segundo = registro.enviarMensaje(sala.codigo, beto.jugador.id, '👍', 0);

      expect(primero).toEqual({
        ok: true,
        sala,
        mensaje: { id: 1, jugadorId: ana.id, nombre: 'Ana', texto: 'hola' },
      });
      expect(segundo.ok && segundo.mensaje).toEqual({
        id: 2,
        jugadorId: beto.jugador.id,
        nombre: 'Beto',
        texto: '👍',
      });
      expect(sala.chat.map((m) => m.texto)).toEqual(['hola', '👍']);
    });

    it('rechaza el cuarto mensaje de un jugador dentro de 5 segundos, sin afectar a los demás', () => {
      const registro = crearRegistroSalas();
      const { sala, jugador: ana } = registro.crear('Ana');
      const beto = registro.unirse(sala.codigo, 'Beto');
      if (!beto.ok) throw new Error(beto.error);

      for (const ahora of [0, 1_000, 2_000]) {
        expect(registro.enviarMensaje(sala.codigo, ana.id, 'a', ahora).ok).toBe(true);
      }
      expect(registro.enviarMensaje(sala.codigo, ana.id, 'a', 4_999)).toEqual({
        ok: false,
        error: 'CHAT_MUY_SEGUIDO',
      });
      expect(registro.enviarMensaje(sala.codigo, beto.jugador.id, 'b', 4_999).ok).toBe(true);
      expect(registro.enviarMensaje(sala.codigo, ana.id, 'a', 5_000).ok).toBe(true);
      expect(registro.enviarMensaje(sala.codigo, ana.id, 'a', 5_000)).toEqual({
        ok: false,
        error: 'CHAT_MUY_SEGUIDO',
      });
      expect(sala.chat).toHaveLength(5);
    });

    it(`guarda solo los últimos ${MENSAJES_GUARDADOS} mensajes`, () => {
      const registro = crearRegistroSalas();
      const { sala, jugador: ana } = registro.crear('Ana');

      for (let i = 1; i <= MENSAJES_GUARDADOS + 1; i++) {
        registro.enviarMensaje(sala.codigo, ana.id, `m${i}`, i * 5_000);
      }

      expect(sala.chat).toHaveLength(MENSAJES_GUARDADOS);
      expect(sala.chat[0]).toMatchObject({ id: 2, texto: 'm2' });
      expect(sala.chat.at(-1)).toMatchObject({ id: MENSAJES_GUARDADOS + 1 });
    });

    it('rechaza mensajes de quien no está en la sala o a una sala inexistente', () => {
      const registro = crearRegistroSalas();
      const { sala, jugador: ana } = registro.crear('Ana');

      expect(registro.enviarMensaje(sala.codigo, 'otro', 'hola', 0)).toEqual({
        ok: false,
        error: 'NO_ESTAS_EN_SALA',
      });
      expect(registro.enviarMensaje('ZZZZZ', ana.id, 'hola', 0)).toEqual({
        ok: false,
        error: 'SALA_NO_EXISTE',
      });
      expect(sala.chat).toEqual([]);
    });
  });
});
