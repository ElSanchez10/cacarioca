<script lang="ts">
  import { type VistaPublica } from '@cacarioca/shared';
  import { onMount } from 'svelte';
  import { scale } from 'svelte/transition';
  import Marcador from './Marcador.svelte';
  import { duracion } from './movimiento.js';
  import { nombreJugador } from './textos.js';
  import type { Snippet } from 'svelte';

  let {
    vista,
    segundos,
    enviando,
    onsiguiente,
    revancha,
  }: {
    vista: VistaPublica;
    /** Segundos hasta que se reparta la ronda siguiente; `null` sin temporizador. */
    segundos: number | null;
    enviando: boolean;
    onsiguiente: () => void;
    /** Controles de revancha, al terminar la partida. */
    revancha?: Snippet;
  } = $props();

  let titulo: HTMLHeadingElement | undefined = $state();

  const resultado = $derived(vista.resultados.at(-1));
  const terminada = $derived(vista.fase.tipo === 'terminada');
  const ganadorId = $derived(vista.fase.tipo === 'jugando' ? null : vista.fase.ganadorId);

  const encabezado = $derived.by(() => {
    if (terminada) {
      return ganadorId === vista.jugadorId
        ? '¡Ganaste la partida!'
        : `${nombreJugador(vista, ganadorId ?? '')} ganó la partida`;
    }
    const ronda = resultado?.ronda ?? vista.ronda;
    if (ganadorId === null) return `La ronda ${ronda} terminó sin ganador`;
    return ganadorId === vista.jugadorId
      ? `¡Saliste! Ganaste la ronda ${ronda}`
      : `${nombreJugador(vista, ganadorId)} salió y ganó la ronda ${ronda}`;
  });

  /** Jugadores de menos a más puntos acumulados. */
  const posiciones = $derived(
    [...vista.jugadores].sort((a, b) => a.puntos - b.puntos || b.rondasGanadas - a.rondasGanadas),
  );

  onMount(() => titulo?.focus());
</script>

<section
  class="fin tarjeta"
  aria-labelledby="titulo-fin"
  data-fin={terminada ? 'partida' : 'ronda'}
  in:scale={{ duration: duracion(250), start: 0.9 }}
>
  <h2 id="titulo-fin" class="fin-titulo" tabindex="-1" bind:this={titulo}>{encabezado}</h2>
  {#if ganadorId === null && !terminada}
    <p class="ayuda">Se acabó el mazo: todos suman lo que tienen en la mano</p>
  {/if}

  {#if terminada}
    <ol class="fin-posiciones">
      {#each posiciones as jugador (jugador.id)}
        <li class={[jugador.id === ganadorId && 'fin-ganador']}>
          <span>{jugador.nombre}{jugador.id === vista.jugadorId ? ' (tú)' : ''}</span>
          <span class="fin-puntos">{jugador.puntos} pts</span>
        </li>
      {/each}
    </ol>
    <Marcador {vista} />
    {@render revancha?.()}
  {:else if resultado}
    <table class="fin-tabla">
      <caption class="solo-lector">Puntos de la ronda {resultado.ronda}</caption>
      <thead>
        <tr>
          <th scope="col">Jugador</th>
          <th scope="col">Ronda</th>
          <th scope="col">Total</th>
        </tr>
      </thead>
      <tbody>
        {#each vista.jugadores as jugador (jugador.id)}
          <tr class={[jugador.id === ganadorId && 'fin-ganador']}>
            <th scope="row">{jugador.nombre}</th>
            <td>+{resultado.puntos.find((p) => p.jugadorId === jugador.id)?.puntos ?? 0}</td>
            <td>{jugador.puntos}</td>
          </tr>
        {/each}
      </tbody>
    </table>
    <p class="ayuda" role="status">
      {resultado.ronda < vista.contratos.length
        ? `La ronda ${resultado.ronda + 1} empieza${segundos !== null ? ` en ${segundos} s` : ' en un momento'}`
        : ''}
    </p>
    <button type="button" class="boton boton-primario" disabled={enviando} onclick={onsiguiente}>
      Siguiente ronda
    </button>
  {/if}
</section>

<style>
  .fin {
    border-color: var(--color-turno-borde);
    box-shadow:
      0 0 0 2px var(--color-turno-borde),
      0 12px 32px rgba(0, 0, 0, 0.5);
  }

  .fin-titulo {
    font-size: var(--texto-fin);
    line-height: 1.15;
    text-align: center;
  }

  .fin-titulo:focus {
    outline: none;
  }

  .fin-tabla {
    width: 100%;
    border-collapse: collapse;
    font-variant-numeric: tabular-nums;
  }

  .fin-tabla th,
  .fin-tabla td {
    padding: var(--espacio-1) var(--espacio-2);
    border-bottom: 1px solid var(--borde-translucido);
    text-align: right;
  }

  .fin-tabla th:first-child {
    text-align: left;
    overflow-wrap: anywhere;
  }

  .fin-posiciones {
    display: grid;
    gap: var(--espacio-1);
    margin: 0;
    padding-left: var(--espacio-5);
    font-weight: 700;
  }

  .fin-posiciones li > span {
    display: inline-flex;
    gap: var(--espacio-2);
  }

  .fin-puntos {
    margin-left: var(--espacio-2);
    color: var(--color-texto-atenuado);
    font-variant-numeric: tabular-nums;
  }

  .fin-ganador {
    color: var(--color-primario);
  }

  .fin-ganador :is(th, td, span) {
    font-weight: 900;
  }
</style>
