<script lang="ts">
  import type { Carta as TipoCarta } from '@cacarioca/shared';
  import { flip } from 'svelte/animate';
  import { fly } from 'svelte/transition';
  import Carta from './Carta.svelte';
  import { duracion } from './movimiento.js';
  import { ordenarMano, type Orden } from './orden.js';
  import { cantidadCartas } from './textos.js';

  /** Parte mínima de cada carta que queda a la vista en una fila, como fracción de su ancho. */
  const MINIMO_VISIBLE = 0.6;
  /** Parte de la fila de arriba que asoma sobre la de abajo, como fracción del alto de la carta. */
  const ASOMA = 0.55;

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

  let lista: HTMLUListElement | undefined = $state();
  let medida: HTMLSpanElement | undefined = $state();
  let anchoLista = $state(0);
  let anchoCarta = $state(0);

  /** Dos filas cuando en una sola las cartas se enciman demasiado. */
  const filas = $derived(
    anchoLista > 0 &&
      anchoCarta > 0 &&
      anchoLista < anchoCarta * (1 + MINIMO_VISIBLE * (visibles.length - 1))
      ? 2
      : 1,
  );
  const columnas = $derived(Math.max(1, Math.ceil(visibles.length / filas)));
  const plantillaColumnas = $derived(
    columnas > 1
      ? `repeat(${columnas - 1}, min(calc(var(--ancho-carta) + var(--espacio-1)), calc((100% - var(--ancho-carta)) / ${columnas - 1}))) var(--ancho-carta)`
      : 'var(--ancho-carta)',
  );
  const plantillaFilas = $derived(
    filas > 1 ? `calc(var(--alto-carta) * ${ASOMA}) var(--alto-carta)` : 'var(--alto-carta)',
  );

  $effect(() => {
    // Mide el ancho disponible y el de una carta para decidir cuántas filas usa la mano.
    if (!lista || !medida || typeof ResizeObserver === 'undefined') return;
    const medir = () => {
      anchoLista = lista?.clientWidth ?? 0;
      anchoCarta = medida?.offsetWidth ?? 0;
    };
    const observador = new ResizeObserver(medir);
    observador.observe(lista);
    medir();
    return () => observador.disconnect();
  });
</script>

<div class="mano-cabecera">
  <h2 id="titulo-mano">Tu mano <span class="mano-cantidad">{cantidadCartas(mano.length)}</span></h2>
  <span class="mano-medida" aria-hidden="true" bind:this={medida}></span>
  <div class="mano-orden" role="group" aria-label="Ordenar la mano">
    <button
      type="button"
      class="mano-boton"
      aria-pressed={orden === 'numero'}
      onclick={() => (orden = 'numero')}
    >
      Por número
    </button>
    <button
      type="button"
      class="mano-boton"
      aria-pressed={orden === 'palo'}
      onclick={() => (orden = 'palo')}
    >
      Por palo
    </button>
  </div>
</div>

<ul
  class="mano"
  aria-labelledby="titulo-mano"
  bind:this={lista}
  style:grid-template-columns={plantillaColumnas}
  style:grid-template-rows={plantillaFilas}
>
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
    position: relative;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--espacio-2);
  }

  .mano-cabecera h2 {
    font-size: var(--texto-s);
    line-height: 1.2;
  }

  .mano-cantidad {
    color: var(--color-texto-atenuado);
    font-family: var(--fuente-base);
    font-size: var(--texto-xs);
    font-weight: 600;
  }

  .mano-medida {
    position: absolute;
    width: var(--ancho-carta);
    height: 0;
    visibility: hidden;
  }

  .mano-orden {
    display: flex;
    gap: var(--espacio-1);
  }

  .mano-boton {
    min-height: 1.75rem;
    padding: 0 var(--espacio-2);
    background: var(--relleno-suave);
    color: var(--color-texto);
    border: 0;
    border-radius: var(--radio-pildora);
    font: 800 var(--texto-xs) / 1 var(--fuente-base);
    cursor: pointer;
  }

  .mano-boton[aria-pressed='true'] {
    outline: 2px solid var(--color-primario);
    outline-offset: -2px;
  }

  /* Las cartas se enciman para caber en el ancho; con dos filas, la de arriba asoma su índice. */
  .mano {
    display: grid;
    justify-content: center;
    margin: 0;
    padding: var(--espacio-3) 0 0;
    list-style: none;
  }

  /* Reparto: cada carta baja desde el mazo con un pequeño retraso respecto de la anterior. */
  .repartida {
    animation: repartir 400ms cubic-bezier(0.2, 0.8, 0.3, 1) calc(var(--i) * 70ms) both;
  }

  @keyframes repartir {
    from {
      opacity: 0;
      transform: translateY(-45vh) scale(0.6);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .repartida {
      animation: none;
    }
  }

  .mano li {
    display: flex;
    width: var(--ancho-carta);
    height: var(--alto-carta);
  }
</style>
