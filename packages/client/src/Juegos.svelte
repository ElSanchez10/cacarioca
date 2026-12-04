<script lang="ts">
  import type { Juego, Punta, VistaPublica } from '@cacarioca/shared';
  import { flip } from 'svelte/animate';
  import { scale } from 'svelte/transition';
  import Carta from './Carta.svelte';
  import { duracion } from './movimiento.js';
  import { nombreJuego, nombreJugador } from './textos.js';

  let {
    vista,
    destinos,
    onacomodar,
  }: {
    vista: VistaPublica;
    /** Juegos donde cabe la carta elegida, con sus puntas (`null` en un trío); `null` sin carta elegida. */
    destinos: Map<string, (Punta | null)[]> | null;
    onacomodar: (juegoId: string, punta: Punta | null) => void;
  } = $props();

  /** Juegos agrupados por jugador, en el orden de juego. */
  const grupos = $derived(
    vista.jugadores
      .map((jugador) => ({
        jugador,
        juegos: vista.juegos.filter((j) => j.jugadorId === jugador.id),
      }))
      .filter((g) => g.juegos.length > 0),
  );

  function etiquetaPunta(juego: Juego, punta: Punta | null): string {
    const nombre = nombreJuego(juego, vista);
    if (punta === null) return `Acomodar en ${nombre}`;
    return `Acomodar ${punta === 'abajo' ? 'al principio' : 'al final'} de ${nombre}`;
  }
</script>

{#if grupos.length === 0}
  <p class="ayuda juegos-vacio">Todavía nadie se baja</p>
{:else}
  <ul class="juegos-por-jugador">
    {#each grupos as grupo (grupo.jugador.id)}
      <li>
        <p class="juegos-dueno">
          {grupo.jugador.id === vista.jugadorId
            ? 'Tus juegos'
            : nombreJugador(vista, grupo.jugador.id)}
        </p>
        <ul class="juegos">
          {#each grupo.juegos as juego (juego.id)}
            {@const puntas = destinos?.get(juego.id)}
            <li
              class={['juego', puntas && 'juego-cabe', destinos && !puntas && 'juego-apagado']}
              data-juego={juego.id}
              in:scale={{ duration: duracion(200), start: 0.8 }}
            >
              <span class="juego-cartas" role="img" aria-label={nombreJuego(juego, vista)}>
                {#each juego.cartas as carta (carta.id)}
                  <span
                    class="juego-carta"
                    aria-hidden="true"
                    animate:flip={{ duration: duracion(200) }}
                  >
                    <Carta {carta} mini />
                  </span>
                {/each}
              </span>
              {#if puntas}
                <span class="juego-destinos">
                  {#each puntas as punta (punta ?? 'trio')}
                    <button
                      type="button"
                      class="boton boton-secundario juego-destino"
                      aria-label={etiquetaPunta(juego, punta)}
                      onclick={() => onacomodar(juego.id, punta)}
                    >
                      {punta === null ? 'Aquí' : punta === 'abajo' ? '◀ Inicio' : 'Final ▶'}
                    </button>
                  {/each}
                </span>
              {/if}
            </li>
          {/each}
        </ul>
      </li>
    {/each}
  </ul>
{/if}

<style>
  .juegos-por-jugador {
    display: flex;
    flex-wrap: wrap;
    gap: var(--espacio-2) var(--espacio-4);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .juegos {
    display: flex;
    flex-wrap: wrap;
    gap: var(--espacio-1);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .juegos-dueno {
    margin-bottom: 2px;
    color: var(--color-texto-atenuado);
    font-size: 0.6875rem;
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  .juego {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--espacio-1);
    min-width: 0;
    padding: 2px;
    border: 2px solid transparent;
    border-radius: var(--radio-medio);
    transition: opacity var(--transicion);
  }

  .juego-cabe {
    border: 2px dashed var(--color-foco);
    background: var(--relleno-suave);
  }

  .juego-apagado {
    opacity: 0.45;
  }

  .juego-cartas {
    display: flex;
    flex-wrap: wrap;
    min-width: 0;
    row-gap: var(--espacio-1);
  }

  .juego-carta + .juego-carta {
    margin-left: calc(var(--ancho-mini) * -0.4);
  }

  .juego-destinos {
    display: flex;
    gap: var(--espacio-1);
  }

  .juego-destino {
    width: auto;
    min-height: 2.25rem;
    padding: 0 var(--espacio-2);
    font-size: var(--texto-xs);
  }
</style>
