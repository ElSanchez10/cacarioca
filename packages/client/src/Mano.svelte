<script lang="ts">
  import type { Carta as TipoCarta } from '@cacarioca/shared';
  import { flip } from 'svelte/animate';
  import { fly } from 'svelte/transition';
  import Carta from './Carta.svelte';
  import { duracion } from './movimiento.js';
  import { ordenarMano, type Orden } from './orden.js';
  import { cantidadCartas } from './textos.js';

  let {
    mano,
    seleccion,
    apartadas,
    orden = $bindable('llegada'),
    repartiendo = false,
    arrastrables = false,
    onalternar,
  }: {
    mano: readonly TipoCarta[];
    /** Ids elegidos, en el orden en que se eligieron. */
    seleccion: readonly string[];
    /** Ids que ya están en un grupo armado; no se muestran en la mano. */
    apartadas: ReadonlySet<string>;
    orden?: Orden;
    /** Las cartas llegan una a una desde el mazo, como al repartir. */
    repartiendo?: boolean;
    /** Las cartas se pueden arrastrar a los bloques del contrato. */
    arrastrables?: boolean;
    onalternar: (cartaId: string) => void;
  } = $props();

  const visibles = $derived(ordenarMano(mano, orden).filter((c) => !apartadas.has(c.id)));
</script>

<div class="mano-cabecera">
  <h2 id="titulo-mano">Tu mano <span class="mano-cantidad">{cantidadCartas(mano.length)}</span></h2>
  <div class="mano-orden" role="group" aria-label="Ordenar la mano">
    <button
      type="button"
      class="boton boton-secundario"
      aria-pressed={orden === 'numero'}
      onclick={() => (orden = 'numero')}
    >
      Por número
    </button>
    <button
      type="button"
      class="boton boton-secundario"
      aria-pressed={orden === 'palo'}
      onclick={() => (orden = 'palo')}
    >
      Por palo
    </button>
  </div>
</div>

<ul class="mano" aria-labelledby="titulo-mano">
  {#each visibles as carta, i (carta.id)}
    <li
      class={[repartiendo && 'repartida']}
      style:--i={i}
      animate:flip={{ duration: duracion(200) }}
      in:fly={{ y: -40, duration: repartiendo ? 0 : duracion(250) }}
    >
      <Carta
        {carta}
        seleccionada={seleccion.includes(carta.id)}
        arrastrable={arrastrables}
        onactivar={() => onalternar(carta.id)}
      />
    </li>
  {/each}
</ul>

<style>
  .mano-cabecera {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--espacio-2);
  }

  .mano-cantidad {
    color: var(--color-texto-atenuado);
    font-family: var(--fuente-base);
    font-size: var(--texto-s);
    font-weight: 600;
  }

  .mano-orden {
    display: flex;
    gap: var(--espacio-2);
  }

  .mano-orden .boton {
    width: auto;
    padding: 0 var(--espacio-3);
    font-size: var(--texto-s);
  }

  .mano-orden .boton[aria-pressed='true'] {
    outline: 2px solid var(--color-primario);
    outline-offset: -2px;
  }

  /* Hasta 7 cartas por fila en 360 px: una mano de 13 se ve completa en dos filas. */
  .mano {
    --ancho-carta: clamp(2.5rem, 11.5vw, 4rem);
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(var(--ancho-carta), 1fr));
    gap: var(--espacio-3) var(--espacio-1);
    margin: 0;
    padding: var(--espacio-3) 0 0;
    list-style: none;
    justify-items: center;
  }

  /* Reparto: cada carta baja desde el mazo con un pequeño retraso respecto de la anterior. */
  .repartida {
    animation: repartir 400ms cubic-bezier(0.2, 0.8, 0.3, 1) calc(var(--i) * 70ms) both;
  }

  @keyframes repartir {
    from {
      opacity: 0;
      transform: translateY(-45vh) rotate(-12deg) scale(0.6);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .repartida {
      animation: none;
    }
  }

  .mano li {
    display: flex;
    justify-content: center;
    min-width: 0;
    width: 100%;
  }
</style>
