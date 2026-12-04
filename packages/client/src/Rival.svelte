<script lang="ts">
  import type { JugadorVisible } from '@cacarioca/shared';
  import Carta from './Carta.svelte';
  import { cantidadCartas } from './textos.js';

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
    /** Las cartas llegan como al repartir. */
    repartiendo?: boolean;
  } = $props();
</script>

<li
  class={['rival', turno && 'rival-turno', !conectado && 'rival-desconectado']}
  aria-current={turno ? 'true' : undefined}
  data-jugador={jugador.id}
>
  <p class="rival-nombre">
    <span class="rival-nombre-texto">{jugador.nombre}</span>
    <span class="rival-puntos">{jugador.puntos} pts</span>
  </p>
  <p class="rival-estado">
    <span class="rival-mano" aria-label={cantidadCartas(jugador.cartas)} role="img">
      <span class={['rival-dorso', repartiendo && 'repartida']} aria-hidden="true">
        <Carta carta={null} mini />
      </span>
      <span class="rival-cantidad" aria-hidden="true">{jugador.cartas}</span>
    </span>
    {#if turno}<span class="pastilla pastilla-turno">
        Turno{segundos !== null ? ` · ${segundos} s` : ''}
      </span>{/if}
    {#if jugador.bajado}<span class="pastilla pastilla-bajado">Bajado</span>{/if}
    {#if !conectado}<span class="pastilla pastilla-aviso">Desconectado</span>{/if}
  </p>
</li>

<style>
  .rival {
    display: grid;
    gap: 2px;
    min-width: 0;
    padding: var(--espacio-1) var(--espacio-2);
    background: var(--superficie-translucida);
    border: 2px solid var(--borde-translucido);
    border-radius: var(--radio-medio);
  }

  .rival-turno {
    background: var(--color-turno-fondo);
    border-color: var(--color-turno-borde);
    box-shadow: 0 0 14px color-mix(in srgb, var(--color-primario) 35%, transparent);
  }

  .rival-desconectado {
    opacity: 0.7;
  }

  .rival-nombre {
    display: flex;
    align-items: center;
    gap: var(--espacio-1);
    min-width: 0;
    font-size: var(--texto-s);
    font-weight: 800;
    line-height: 1.3;
  }

  .rival-nombre-texto {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .rival-estado {
    display: flex;
    flex-wrap: wrap;
    overflow: hidden;
    align-items: center;
    gap: 2px var(--espacio-1);
    font-size: var(--texto-xs);
    line-height: 1.3;
  }

  .rival-mano {
    --ancho-mini: 0.8rem;
    display: inline-flex;
    align-items: center;
    gap: 3px;
  }

  .repartida {
    animation: llegar 300ms ease-out both;
  }

  @keyframes llegar {
    from {
      opacity: 0;
      transform: translateY(1rem) scale(0.5);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .repartida {
      animation: none;
    }
  }

  .rival-cantidad {
    font-weight: 900;
    font-variant-numeric: tabular-nums;
  }

  .rival-puntos {
    flex-shrink: 0;
    margin-left: auto;
    color: var(--color-texto-atenuado);
    font-size: var(--texto-xs);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .pastilla {
    flex-shrink: 0;
    padding: 0 var(--espacio-1);
    border: 1px solid var(--color-texto-atenuado);
    border-radius: var(--radio-pildora);
    font-size: 0.6875rem;
    font-weight: 800;
    white-space: nowrap;
  }

  .pastilla-turno {
    background: var(--color-primario);
    border-color: var(--color-primario);
    color: var(--color-sobre-primario);
  }

  .pastilla-bajado {
    border-color: var(--color-exito);
    color: var(--color-exito-texto);
  }

  .pastilla-aviso {
    border-color: var(--color-aviso-borde);
    color: var(--color-aviso-texto);
  }
</style>
