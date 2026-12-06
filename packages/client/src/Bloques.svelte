<script lang="ts">
  import { comodinEnPunta, type Carta as TipoCarta, type Punta } from '@cacarioca/shared';
  import Carta from './Carta.svelte';
  import {
    LARGO_BLOQUE,
    bloqueListo,
    cartasDelBloque,
    nombreBloque,
    type Bloque,
  } from './bloques.js';
  import { sinRepeticion } from './teclado.js';
  import { nombreCarta } from './textos.js';

  let {
    bloques,
    porId,
    elegidas,
    onponer,
    ondevolver,
    onvaciar,
    onpunta,
  }: {
    bloques: readonly Bloque[];
    porId: ReadonlyMap<string, TipoCarta>;
    /** Cuántas cartas de la mano están elegidas para poner. */
    elegidas: number;
    /** Pone en el bloque las cartas indicadas o, sin ellas, las elegidas. */
    onponer: (indice: number, ids?: string[]) => void;
    ondevolver: (cartaId: string) => void;
    /** Devuelve a la mano todas las cartas del bloque. */
    onvaciar: (indice: number) => void;
    onpunta: (indice: number, punta: Punta) => void;
  } = $props();

  let encima = $state<number | null>(null);
  /** Bloque que espera la confirmación para vaciarse. */
  let vaciando = $state<number | null>(null);

  function pulsarVaciar(indice: number) {
    if (vaciando !== indice) {
      vaciando = indice;
      return;
    }
    vaciando = null;
    onvaciar(indice);
  }

  function soltar(evento: DragEvent, indice: number) {
    evento.preventDefault();
    encima = null;
    const id = evento.dataTransfer?.getData('text/plain');
    if (id && porId.has(id)) onponer(indice, [id]);
  }

  function descripcion(bloque: Bloque): string {
    if (bloque.tipo === 'trio') return '3 del mismo número';
    if (bloque.tipo === 'escala') return '4 seguidas del mismo palo';
    return bloque.larga === 'real'
      ? 'Las 13 del As a la K, de un solo palo y sin comodines'
      : 'Las 13 del As a la K, de cualquier palo y sin comodines';
  }
</script>

<div class="bloques" role="group" aria-labelledby="titulo-bloques">
  <h3 id="titulo-bloques" class="solo-lector">Tu contrato</h3>
  {#each bloques as bloque, i (i)}
    {@const nombre = nombreBloque(bloques, i)}
    {@const listo = bloqueListo(bloque, porId)}
    {@const cartas = cartasDelBloque(bloque, porId)}
    {@const huecos = Math.max(LARGO_BLOQUE[bloque.tipo] - cartas.length, listo ? 0 : 1)}
    <div
      class={[
        'bloque',
        bloque.tipo === 'larga' && 'bloque-largo',
        listo && 'bloque-listo',
        elegidas > 0 && 'bloque-disponible',
        encima === i && 'bloque-encima',
      ]}
      role="group"
      aria-label={`${nombre}, ${listo ? 'listo' : 'sin completar'}`}
      data-bloque={nombre}
      ondragover={(evento) => {
        evento.preventDefault();
        encima = i;
      }}
      ondragleave={() => (encima = null)}
      ondrop={(evento) => soltar(evento, i)}
    >
      <button
        type="button"
        class="bloque-poner"
        disabled={elegidas === 0}
        aria-label={`Poner en ${nombre}`}
        title={descripcion(bloque)}
        onclick={() => onponer(i)}
      ></button>
      <p class="bloque-cabecera">
        <span class="bloque-nombre">{nombre}</span>
        <span class="bloque-estado">
          {listo
            ? '✓ Listo'
            : elegidas > 0
              ? '+ Poner'
              : `${cartas.length}/${LARGO_BLOQUE[bloque.tipo]}`}
        </span>
        {#if cartas.length > 0}
          <button
            type="button"
            class={['bloque-vaciar', vaciando === i && 'bloque-vaciar-confirmar']}
            aria-label={vaciando === i
              ? `Confirmar: devolver a la mano las cartas de ${nombre}`
              : `Vaciar ${nombre}`}
            onclick={() => pulsarVaciar(i)}
            onkeydown={sinRepeticion}
            onblur={() => {
              if (vaciando === i) vaciando = null;
            }}
          >
            {vaciando === i ? '¿Vaciar?' : '✕'}
          </button>
        {/if}
      </p>
      <span class="bloque-cartas" style:--n={cartas.length + huecos}>
        {#each cartas as carta (carta.id)}
          <span class="bloque-carta">
            <Carta
              {carta}
              mini
              etiqueta={`Devolver ${nombreCarta(carta)} a la mano`}
              onactivar={() => ondevolver(carta.id)}
            />
          </span>
        {/each}
        {#each { length: huecos }, h (h)}
          <span class="bloque-carta hueco" aria-hidden="true"></span>
        {/each}
      </span>
      {#if bloque.tipo === 'escala' && comodinEnPunta(cartas)}
        <span class="bloque-punta" role="group" aria-label={`Comodín de ${nombre}`}>
          <button
            type="button"
            aria-label="Comodín al inicio"
            aria-pressed={bloque.punta === 'abajo'}
            onclick={() => onpunta(i, 'abajo')}
          >
            ★ inicio
          </button>
          <button
            type="button"
            aria-label="Comodín al final"
            aria-pressed={bloque.punta !== 'abajo'}
            onclick={() => onpunta(i, 'arriba')}
          >
            ★ final
          </button>
        </span>
      {/if}
    </div>
  {/each}
</div>

<style>
  .bloques {
    display: flex;
    justify-content: center;
    gap: var(--espacio-1);
    min-width: 0;
  }

  .bloque {
    position: relative;
    display: grid;
    flex: 1 1 0;
    align-content: start;
    max-width: calc(var(--ancho-mini) * 8);
    gap: 2px;
    min-width: 0;
    padding: var(--espacio-1) var(--espacio-2) var(--espacio-2);
    background: color-mix(in srgb, var(--tapete-oscuro) 45%, transparent);
    border: 2px dashed var(--borde-translucido);
    border-radius: var(--radio-medio);
    transition:
      border-color var(--transicion),
      background-color var(--transicion);
  }

  .bloque-largo {
    max-width: none;
  }

  .bloque-disponible {
    border-style: solid;
    border-color: var(--color-foco);
    background: color-mix(in srgb, var(--color-foco) 10%, transparent);
  }

  .bloque-encima {
    border-color: var(--color-foco);
    background: var(--relleno-suave);
  }

  .bloque-listo {
    border: 2px solid var(--color-exito);
    background: var(--color-exito-fondo);
  }

  /* Toda la bandeja es el botón para poner; las cartas y los botones de la punta van encima. */
  .bloque-poner {
    position: absolute;
    inset: 0;
    padding: 0;
    background: transparent;
    border: 0;
    border-radius: inherit;
    cursor: pointer;
  }

  .bloque-poner:disabled {
    cursor: default;
  }

  .bloque-cabecera {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--espacio-1);
    min-width: 0;
    color: var(--color-texto-atenuado);
    font-size: 0.6875rem;
    font-weight: 900;
    letter-spacing: 0.04em;
    line-height: 1.2;
    text-transform: uppercase;
    pointer-events: none;
  }

  .bloque-nombre {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .bloque-estado {
    flex-shrink: 0;
    margin-left: auto;
  }

  /* Encima de la bandeja; el área de toque crece sin agrandar la cabecera. */
  .bloque-vaciar {
    position: relative;
    flex-shrink: 0;
    min-width: 1.5rem;
    min-height: 1.5rem;
    margin-block: -0.4rem;
    margin-right: calc(var(--espacio-1) * -1);
    padding: 0 var(--espacio-1);
    background: transparent;
    color: var(--color-texto-atenuado);
    border: 0;
    border-radius: var(--radio-chico);
    font: 900 0.75rem / 1 var(--fuente-base);
    letter-spacing: normal;
    text-transform: none;
    cursor: pointer;
    pointer-events: auto;
  }

  .bloque-vaciar:hover {
    background: var(--relleno-suave);
    color: var(--color-texto);
  }

  .bloque-vaciar-confirmar,
  .bloque-vaciar-confirmar:hover {
    background: var(--color-peligro);
    color: var(--color-sobre-peligro);
  }

  .bloque-listo .bloque-estado {
    color: var(--color-exito-texto);
  }

  .bloque-disponible:not(.bloque-listo) .bloque-estado {
    color: var(--color-foco);
  }

  /* Las cartas se enciman lo justo para que todas quepan en el ancho de la bandeja. */
  .bloque-cartas {
    display: flex;
    min-width: 0;
    pointer-events: none;
  }

  .bloque-carta {
    position: relative;
    flex-shrink: 0;
    pointer-events: auto;
  }

  .bloque-carta + .bloque-carta {
    margin-left: min(
      calc(var(--ancho-mini) * -0.3),
      calc((100% - var(--n) * var(--ancho-mini)) / max(var(--n) - 1, 1))
    );
  }

  .bloque-carta.hueco + .bloque-carta.hueco {
    margin-left: min(2px, calc((100% - var(--n) * var(--ancho-mini)) / max(var(--n) - 1, 1)));
  }

  .hueco {
    width: var(--ancho-mini);
    aspect-ratio: 5 / 7;
    border: 1.5px dashed color-mix(in srgb, var(--color-texto-atenuado) 60%, transparent);
    border-radius: calc(var(--ancho-mini) * 0.14);
    pointer-events: none;
  }

  .bloque-disponible:not(.bloque-listo) .hueco {
    border-color: var(--color-foco);
  }

  .bloque-punta {
    position: relative;
    display: flex;
    gap: 2px;
  }

  .bloque-punta button {
    flex: 1;
    min-height: 1.75rem;
    padding: 0 var(--espacio-1);
    background: var(--relleno-suave);
    color: var(--color-texto);
    border: 0;
    border-radius: var(--radio-chico);
    font: 800 0.6875rem / 1 var(--fuente-base);
    cursor: pointer;
  }

  .bloque-punta button[aria-pressed='true'] {
    outline: 2px solid var(--color-primario);
    outline-offset: -2px;
  }
</style>
