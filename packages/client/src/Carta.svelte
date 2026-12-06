<script lang="ts">
  import type { Carta } from '@cacarioca/shared';
  import retratoComodin from './assets/comodin.webp';
  import { sinRepeticion } from './teclado.js';
  import { nombreCarta, rangoDe, simboloPalo } from './textos.js';

  let {
    carta,
    mini = false,
    seleccionada = false,
    cabe = false,
    apagada = false,
    deshabilitada = false,
    etiqueta,
    arrastrable = false,
    onactivar,
  }: {
    /** `null` dibuja el dorso. */
    carta: Carta | null;
    /** Tamaño chico, para los juegos de la mesa y las manos de los rivales. */
    mini?: boolean;
    /** Elegida en la mano: sube y lleva una marca. */
    seleccionada?: boolean;
    /** Se puede dejar aquí: borde punteado y una marca. */
    cabe?: boolean;
    /** No disponible ahora: atenuada y rayada. */
    apagada?: boolean;
    /** Como botón, no se puede activar. */
    deshabilitada?: boolean;
    /** Nombre accesible; por defecto, el de la carta. */
    etiqueta?: string;
    /** Como botón, se puede arrastrar con el mouse; lleva el id de la carta. */
    arrastrable?: boolean;
    /** Con esta función la carta es un botón; sin ella, una imagen. */
    onactivar?: () => void;
  } = $props();

  const roja = $derived(
    carta?.tipo === 'normal' && (carta.palo === 'corazones' || carta.palo === 'diamantes'),
  );
  const nombre = $derived(etiqueta ?? (carta ? nombreCarta(carta) : 'Carta boca abajo'));
  const clases = $derived([
    'carta',
    carta === null ? 'carta-dorso' : carta.tipo === 'comodin' ? 'carta-comodin' : 'carta-frente',
    roja && 'carta-roja',
    mini && 'carta-mini',
    seleccionada && 'carta-seleccionada',
    cabe && 'carta-cabe',
    apagada && 'carta-apagada',
  ]);
</script>

{#snippet cara(carta: Carta | null)}
  {#if carta === null}
    <span class="emblema"><span class="rombo"></span><b>C</b></span>
  {:else if carta.tipo === 'comodin'}
    <span class="retrato"><img src={retratoComodin} alt="" draggable="false" /></span>
    <span class="indice">★</span>
    <span class="indice indice-b">★</span>
  {:else}
    <span class="indice">{rangoDe(carta.numero)}<small>{simboloPalo(carta.palo)}</small></span>
    <span class="centro">{simboloPalo(carta.palo)}</span>
    <span class="indice indice-b">
      {rangoDe(carta.numero)}<small>{simboloPalo(carta.palo)}</small>
    </span>
  {/if}
  {#if seleccionada}<span class="marca">✓</span>{:else if cabe}<span class="marca">+</span>{/if}
{/snippet}

{#if onactivar}
  <button
    type="button"
    class={clases}
    aria-label={nombre}
    aria-pressed={seleccionada}
    disabled={deshabilitada}
    data-carta={carta?.id}
    draggable={arrastrable}
    ondragstart={(evento) => {
      if (!carta || !evento.dataTransfer) return;
      evento.dataTransfer.setData('text/plain', carta.id);
      evento.dataTransfer.effectAllowed = 'move';
    }}
    onclick={onactivar}
    onkeydown={sinRepeticion}
  >
    <span class="cara" aria-hidden="true">{@render cara(carta)}</span>
  </button>
{:else}
  <span class={clases} role="img" aria-label={nombre} data-carta={carta?.id}>
    <span class="cara" aria-hidden="true">{@render cara(carta)}</span>
  </span>
{/if}

<style>
  .carta {
    --w: var(--ancho-carta);
    position: relative;
    display: block;
    flex-shrink: 0;
    width: var(--w);
    min-width: 0;
    aspect-ratio: 5 / 7;
    padding: 0;
    background: var(--color-carta-fondo);
    color: var(--color-palo-negro);
    border: 0;
    border-radius: calc(var(--w) * 0.14);
    box-shadow: 0 3px 8px rgba(0, 0, 0, 0.35);
    /* Misma letra en todas partes, aunque la carta quede dentro de un botón que no la hereda. */
    font: inherit;
    font-family: var(--fuente-base);
    user-select: none;
    transition:
      transform var(--transicion),
      box-shadow var(--transicion),
      opacity var(--transicion);
  }

  button.carta {
    cursor: pointer;
  }

  button.carta:disabled {
    cursor: not-allowed;
  }

  .carta-mini {
    --w: var(--ancho-mini);
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.45);
  }

  .carta-roja {
    color: var(--color-palo-rojo);
  }

  .cara {
    position: absolute;
    inset: 0;
    overflow: hidden;
    border-radius: inherit;
  }

  .indice {
    position: absolute;
    top: calc(var(--w) * 0.06);
    left: calc(var(--w) * 0.08);
    display: flex;
    flex-direction: column;
    align-items: center;
    font-weight: 900;
    font-size: max(0.7rem, calc(var(--w) * 0.26));
    line-height: 1;
  }

  .indice small {
    font-size: max(0.6rem, calc(var(--w) * 0.22));
  }

  .indice-b {
    top: auto;
    left: auto;
    right: calc(var(--w) * 0.08);
    bottom: calc(var(--w) * 0.06);
    transform: rotate(180deg);
  }

  .centro {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    font-size: calc(var(--w) * 0.46);
    line-height: 1;
  }

  /* En la versión mini solo queda el índice de arriba, más grande. */
  .carta-mini .indice {
    font-size: max(0.7rem, calc(var(--w) * 0.36));
  }

  .carta-mini .indice small {
    font-size: max(0.6rem, calc(var(--w) * 0.32));
  }

  .carta-mini .indice-b,
  .carta-mini .centro {
    display: none;
  }

  .carta-comodin {
    color: var(--color-palo-rojo);
  }

  .retrato {
    position: absolute;
    inset: calc(var(--w) * 0.07);
    overflow: hidden;
    border-radius: calc(var(--w) * 0.08);
    box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.3);
  }

  .retrato img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    pointer-events: none;
  }

  .carta-mini .retrato {
    inset: calc(var(--w) * 0.05);
  }

  /* El índice va sobre el retrato, en una pestaña del color de la carta. */
  .carta-comodin .indice {
    top: calc(var(--w) * 0.03);
    left: calc(var(--w) * 0.03);
    padding: calc(var(--w) * 0.04) calc(var(--w) * 0.06);
    background: var(--color-carta-fondo);
    border-radius: calc(var(--w) * 0.08);
  }

  .carta-comodin .indice-b {
    top: auto;
    left: auto;
    right: calc(var(--w) * 0.03);
    bottom: calc(var(--w) * 0.03);
  }

  .carta-dorso {
    background: repeating-linear-gradient(
      45deg,
      var(--color-dorso) 0 calc(var(--w) * 0.07),
      var(--color-dorso-raya) calc(var(--w) * 0.07) calc(var(--w) * 0.1)
    );
    border: calc(var(--w) * 0.06) solid var(--color-carta-fondo);
  }

  .emblema {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
  }

  .rombo {
    grid-area: 1 / 1;
    width: calc(var(--w) * 0.48);
    aspect-ratio: 1;
    background: var(--color-dorso-emblema);
    border: calc(var(--w) * 0.04) solid var(--color-dorso);
    transform: rotate(45deg);
  }

  .emblema b {
    position: relative;
    grid-area: 1 / 1;
    color: var(--color-dorso-raya);
    font-family: var(--fuente-titulo);
    font-size: calc(var(--w) * 0.34);
    font-weight: 400;
    line-height: 1;
  }

  .marca {
    position: absolute;
    top: calc(var(--w) * -0.12);
    right: calc(var(--w) * -0.12);
    display: grid;
    place-items: center;
    width: max(1.1rem, calc(var(--w) * 0.34));
    aspect-ratio: 1;
    background: var(--color-primario);
    color: var(--color-sobre-primario);
    border: 2px solid var(--color-carta-fondo);
    border-radius: 50%;
    font-size: max(0.7rem, calc(var(--w) * 0.22));
    font-weight: 900;
    line-height: 1;
  }

  .carta:has(.marca) .cara {
    overflow: visible;
  }

  .carta-seleccionada {
    transform: translateY(-14%);
    box-shadow:
      0 0 0 3px var(--color-primario),
      0 8px 14px rgba(0, 0, 0, 0.45);
  }

  .carta-cabe {
    outline: 3px dashed var(--color-foco);
    outline-offset: 2px;
  }

  .carta-apagada {
    opacity: 0.45;
    filter: grayscale(0.6);
  }

  .carta-apagada .cara::after {
    content: '';
    position: absolute;
    inset: 0;
    background: repeating-linear-gradient(-45deg, transparent 0 6px, rgba(0, 0, 0, 0.18) 6px 8px);
  }
</style>
