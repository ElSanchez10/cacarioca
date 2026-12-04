<script lang="ts">
  import type { JugadorVisible } from '@cacarioca/shared';
  import Carta from './Carta.svelte';
  import { cantidadCartas } from './textos.js';

  /** Dorsos que se dibujan como máximo; el resto se cuenta. */
  const DORSOS_MAXIMOS = 6;

  let {
    jugador,
    turno,
    conectado,
    segundos,
    repartiendo = false,
  }: {
    jugador: JugadorVisible;
    turno: boolean;
    conectado: boolean;
    /** Segundos que le quedan si tiene el turno; `null` sin temporizador. */
    segundos: number | null;
    /** Los dorsos llegan uno a uno, como al repartir. */
    repartiendo?: boolean;
  } = $props();
</script>

<li
  class={['rival', turno && 'rival-turno', !conectado && 'rival-desconectado']}
  aria-current={turno ? 'true' : undefined}
  data-jugador={jugador.id}
>
  <p class="rival-nombre">
    {jugador.nombre}
    {#if turno}<span class="pastilla pastilla-turno">
        Turno{segundos !== null ? ` · ${segundos} s` : ''}
      </span>{/if}
  </p>
  <div class="rival-mano" aria-label={cantidadCartas(jugador.cartas)} role="img">
    {#each { length: Math.min(jugador.cartas, DORSOS_MAXIMOS) }, i (i)}
      <span class={['rival-dorso', repartiendo && 'repartida']} style:--i={i} aria-hidden="true">
        <Carta carta={null} mini />
      </span>
    {/each}
    <span class="rival-cantidad" aria-hidden="true">{jugador.cartas}</span>
  </div>
  <p class="rival-estado">
    {#if jugador.bajado}<span class="pastilla">Bajado</span>{/if}
    {#if !conectado}<span class="pastilla pastilla-aviso">Desconectado</span>{/if}
    <span class="rival-puntos">{jugador.puntos} pts</span>
  </p>
</li>

<style>
  .rival {
    display: grid;
    gap: var(--espacio-1);
    min-width: 0;
    padding: var(--espacio-2) var(--espacio-3);
    background: var(--superficie-translucida);
    border: 2px solid var(--borde-translucido);
    border-radius: var(--radio-grande);
  }

  .rival-turno {
    background: var(--color-turno-fondo);
    border-color: var(--color-turno-borde);
  }

  .rival-desconectado {
    opacity: 0.7;
  }

  .rival-nombre {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--espacio-1) var(--espacio-2);
    font-weight: 800;
    overflow-wrap: anywhere;
  }

  .rival-mano {
    display: flex;
    align-items: center;
    min-height: calc(var(--ancho-mini) * 1.4);
  }

  .repartida {
    animation: llegar 300ms ease-out calc(var(--i) * 140ms) both;
  }

  @keyframes llegar {
    from {
      opacity: 0;
      transform: translateY(2rem) scale(0.5);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .repartida {
      animation: none;
    }
  }

  .rival-dorso + .rival-dorso {
    margin-left: calc(var(--ancho-mini) * -0.6);
  }

  .rival-cantidad {
    margin-left: var(--espacio-2);
    font-weight: 900;
    font-variant-numeric: tabular-nums;
  }

  .rival-estado {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--espacio-1);
    font-size: var(--texto-xs);
  }

  .rival-puntos {
    color: var(--color-texto-atenuado);
    font-variant-numeric: tabular-nums;
  }

  .pastilla {
    padding: 0 var(--espacio-2);
    border: 1px solid var(--color-texto-atenuado);
    border-radius: var(--radio-pildora);
    font-size: var(--texto-xs);
    font-weight: 800;
  }

  .pastilla-turno {
    background: var(--color-primario);
    border-color: var(--color-primario);
    color: var(--color-sobre-primario);
  }

  .pastilla-aviso {
    border-color: var(--color-aviso-borde);
    color: var(--color-aviso-texto);
  }
</style>
