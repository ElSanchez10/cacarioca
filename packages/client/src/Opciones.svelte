<script lang="ts">
  import { SEGUNDOS_TURNO, type OpcionesSala } from '@cacarioca/shared';
  import { reglasDeSala } from './textos.js';

  let {
    opciones,
    soyAnfitrion,
    enviando,
    error,
    oncambiar,
  }: {
    opciones: OpcionesSala;
    soyAnfitrion: boolean;
    enviando: boolean;
    error: string;
    /** Devuelve si el servidor aceptó el cambio. */
    oncambiar: (opciones: OpcionesSala) => Promise<boolean>;
  } = $props();

  /** Cambio enviado; se muestra hasta que el servidor lo confirma o falla. */
  let pendiente = $state<OpcionesSala | null>(null);
  let seccion: HTMLElement | undefined = $state();

  const mostradas = $derived(pendiente ?? opciones);

  $effect(() => {
    // El cambio pendiente se da por hecho cuando el servidor devuelve esos mismos valores.
    if (pendiente && pendiente.segundosTurno === opciones.segundosTurno) {
      pendiente = null;
    }
  });

  /** Deja cada control con el valor mostrado, aunque el navegador ya lo haya cambiado. */
  function sincronizar() {
    for (const control of seccion?.querySelectorAll('input') ?? []) {
      control.checked = String(mostradas.segundosTurno) === control.value;
    }
  }

  async function cambiar(cambio: Partial<OpcionesSala>) {
    if (pendiente || enviando) return sincronizar();
    pendiente = { ...opciones, ...cambio };
    if (!(await oncambiar(pendiente))) pendiente = null;
  }
</script>

<section
  class="tarjeta opciones"
  aria-labelledby="titulo-opciones"
  aria-busy={pendiente !== null}
  data-seccion="opciones"
  data-enviando={pendiente !== null}
  bind:this={seccion}
>
  <h2 id="titulo-opciones">Opciones de la sala</h2>
  {#if soyAnfitrion}
    <div class="opciones-lista">
      <fieldset class="tiempos" data-opcion="tiempo" aria-describedby="ayuda-tiempo">
        <legend>Tiempo de turno</legend>
        {#each SEGUNDOS_TURNO as segundos (segundos)}
          <label class="tiempo">
            <input
              type="radio"
              name="segundos-turno"
              value={segundos}
              checked={mostradas.segundosTurno === segundos}
              onchange={() => cambiar({ segundosTurno: segundos })}
            />
            {segundos === 0 ? 'Sin límite' : `${segundos} s`}
          </label>
        {/each}
      </fieldset>
      <p id="ayuda-tiempo" class="ayuda">{reglasDeSala(mostradas)[0]?.detalle}</p>
    </div>
    {#if error}
      <p id="error-opciones" class="mensaje-error" role="alert">{error}</p>
    {/if}
  {:else}
    <dl class="opciones-resumen" data-opciones-resumen>
      {#each reglasDeSala(opciones) as regla (regla.nombre)}
        <div class="opcion-fila">
          <dt>{regla.nombre}</dt>
          <dd class="opcion-valor">{regla.valor}</dd>
          <dd class="opcion-detalle">{regla.detalle}</dd>
        </div>
      {/each}
    </dl>
    <p class="ayuda resumen-pie">Solo el anfitrión puede cambiar las opciones</p>
  {/if}
</section>

<style>
  .opciones-lista {
    display: grid;
    gap: var(--espacio-3);
  }

  .opciones[aria-busy='true'] .tiempo {
    opacity: 0.7;
    cursor: progress;
  }

  .tiempos {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--espacio-2);
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;
  }

  .tiempos legend {
    margin-bottom: var(--espacio-2);
    padding: 0;
    font-size: var(--texto-s);
    font-weight: 600;
  }

  .tiempo {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: var(--alto-control);
    background: var(--color-superficie);
    border: 2px solid var(--color-borde-campo);
    border-radius: var(--radio-medio);
    font-weight: 600;
    cursor: pointer;
  }

  .tiempo input {
    position: absolute;
    inset: 0;
    margin: 0;
    opacity: 0;
    cursor: pointer;
  }

  .tiempo:hover {
    background: var(--color-turno-fondo);
  }

  .tiempo:has(input:checked) {
    background: var(--color-primario);
    border-color: var(--color-primario);
    color: var(--color-sobre-primario);
  }

  .tiempo:has(input:checked)::before {
    content: '✓';
    margin-right: var(--espacio-1);
  }

  .tiempo:has(input:focus-visible) {
    outline: var(--grosor-foco) solid var(--color-foco);
    outline-offset: 2px;
  }

  .opciones-resumen {
    display: grid;
    gap: var(--espacio-2);
    margin: 0;
  }

  .opcion-fila {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: var(--espacio-1) var(--espacio-3);
    padding: var(--espacio-2) var(--espacio-3);
    background: var(--color-fondo);
    border: 1px solid var(--color-borde);
    border-radius: var(--radio-medio);
  }

  .opcion-fila dt {
    color: var(--color-texto-atenuado);
  }

  .opcion-fila dd {
    margin: 0;
  }

  .opcion-valor {
    color: var(--color-primario);
    font-weight: 700;
    text-align: right;
  }

  .opcion-detalle {
    grid-column: 1 / -1;
    color: var(--color-texto-atenuado);
    font-size: var(--texto-s);
  }

  .resumen-pie {
    text-align: center;
  }
</style>
