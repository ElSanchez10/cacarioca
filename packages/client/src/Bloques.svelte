<script lang="ts">
  import { comodinEnPunta, type Carta as TipoCarta, type Punta } from '@cacarioca/shared';
  import Carta from './Carta.svelte';
  import { bloqueListo, cartasDelBloque, nombreBloque, type Bloque } from './bloques.js';
  import { nombreCarta } from './textos.js';

  let {
    bloques,
    porId,
    elegidas,
    onponer,
    ondevolver,
    onpunta,
  }: {
    bloques: readonly Bloque[];
    porId: ReadonlyMap<string, TipoCarta>;
    /** Cuántas cartas de la mano están elegidas para poner. */
    elegidas: number;
    /** Pone en el bloque las cartas indicadas o, sin ellas, las elegidas. */
    onponer: (indice: number, ids?: string[]) => void;
    ondevolver: (cartaId: string) => void;
    onpunta: (indice: number, punta: Punta) => void;
  } = $props();

  let encima = $state<number | null>(null);

  function soltar(evento: DragEvent, indice: number) {
    evento.preventDefault();
    encima = null;
    const id = evento.dataTransfer?.getData('text/plain');
    if (id && porId.has(id)) onponer(indice, [id]);
  }
</script>

<div class="bloques" role="group" aria-labelledby="titulo-bloques">
  <h3 id="titulo-bloques" class="bloques-titulo">Tu contrato</h3>
  {#each bloques as bloque, i (i)}
    {@const nombre = nombreBloque(bloques, i)}
    {@const listo = bloqueListo(bloque, porId)}
    {@const cartas = cartasDelBloque(bloque, porId)}
    <div
      class={['bloque', listo && 'bloque-listo', encima === i && 'bloque-encima']}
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
      <p class="bloque-nombre">
        {nombre}
        {#if listo}<span class="bloque-estado">✓ Listo</span>{/if}
      </p>
      {#if cartas.length > 0}
        <span class="bloque-cartas">
          {#each cartas as carta (carta.id)}
            <Carta
              {carta}
              mini
              etiqueta={`Devolver ${nombreCarta(carta)} a la mano`}
              onactivar={() => ondevolver(carta.id)}
            />
          {/each}
        </span>
      {:else}
        <span class="bloque-vacio">
          {bloque.tipo === 'trio'
            ? '3 del mismo número'
            : bloque.tipo === 'escala'
              ? '4 seguidas del mismo palo'
              : bloque.larga === 'real'
                ? 'Las 13 del As a la K, de un solo palo y sin comodines'
                : 'Las 13 del As a la K, de cualquier palo, con comodines'}
        </span>
      {/if}
      {#if bloque.tipo === 'escala' && comodinEnPunta(cartas)}
        <span class="bloque-punta" role="group" aria-label={`Comodín de ${nombre}`}>
          <button
            type="button"
            class="boton boton-secundario"
            aria-pressed={bloque.punta === 'abajo'}
            onclick={() => onpunta(i, 'abajo')}
          >
            Comodín al inicio
          </button>
          <button
            type="button"
            class="boton boton-secundario"
            aria-pressed={bloque.punta !== 'abajo'}
            onclick={() => onpunta(i, 'arriba')}
          >
            Comodín al final
          </button>
        </span>
      {/if}
      <button
        type="button"
        class="boton boton-secundario bloque-poner"
        disabled={elegidas === 0}
        aria-label={`Poner en ${nombre}`}
        onclick={() => onponer(i)}
      >
        Poner aquí
      </button>
    </div>
  {/each}
</div>

<style>
  .bloques {
    display: grid;
    gap: var(--espacio-2);
  }

  .bloques-titulo {
    font-family: var(--fuente-titulo);
    font-size: var(--texto-m);
    font-weight: 400;
  }

  .bloque {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--espacio-2);
    min-height: 3.5rem;
    padding: var(--espacio-2);
    border: 2px dashed var(--borde-translucido);
    border-radius: var(--radio-medio);
    transition:
      border-color var(--transicion),
      background-color var(--transicion);
  }

  .bloque-encima {
    border-color: var(--color-foco);
    background: var(--relleno-suave);
  }

  .bloque-listo {
    border: 3px solid var(--color-exito);
    background: var(--color-exito-fondo);
  }

  .bloque-nombre {
    display: flex;
    flex-direction: column;
    min-width: 4.5rem;
    font-size: var(--texto-s);
    font-weight: 800;
  }

  .bloque-estado {
    color: var(--color-exito-texto);
    font-size: var(--texto-xs);
  }

  .bloque-cartas {
    display: flex;
    flex-wrap: wrap;
    gap: 2px;
    flex: 1;
    min-width: 0;
  }

  .bloque-vacio {
    flex: 1;
    color: var(--color-texto-atenuado);
    font-size: var(--texto-xs);
  }

  .bloque-punta {
    display: flex;
    gap: var(--espacio-1);
  }

  .bloque-punta .boton {
    width: auto;
    padding: 0 var(--espacio-2);
    font-size: var(--texto-xs);
  }

  .bloque-punta .boton[aria-pressed='true'] {
    outline: 2px solid var(--color-primario);
    outline-offset: -2px;
  }

  .bloque-poner {
    width: auto;
    margin-left: auto;
    padding: 0 var(--espacio-3);
    font-size: var(--texto-s);
  }
</style>
