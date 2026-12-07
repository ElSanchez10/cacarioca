<script lang="ts">
  import Inicio from './Inicio.svelte';
  import Mesa from './Mesa.svelte';
  import type { EstadoSala } from './sala.svelte.js';
  import SalaEspera from './SalaEspera.svelte';

  let { estado }: { estado: EstadoSala } = $props();

  const partida = $derived(estado.partida.vista);
  const terminada = $derived(partida?.fase.tipo === 'terminada');
  /** La mesa sigue montada mientras anima el final de la ronda. */
  const enMesa = $derived(
    (estado.vista?.enPartida === true || estado.partida.animando) && partida !== null && !terminada,
  );
</script>

<div class="aviso-conexion" role="status" aria-live="polite" aria-atomic="true">
  {#if estado.avisoSinConexion}
    <p class="banner">Sin conexión con el servidor. Reintentando…</p>
  {/if}
</div>

<main class={['pagina', (enMesa || terminada) && 'pagina-mesa']}>
  <div class={['columna', (enMesa || terminada) && 'columna-mesa']}>
    {#if estado.vista && estado.jugadorId}
      {#if terminada && partida}
        <!-- Rama propia: la ronda siguiente vuelve a montar la mesa y anima el reparto. -->
        <Mesa {estado} vista={partida} />
      {:else if enMesa && partida}
        <Mesa {estado} vista={partida} />
      {:else if estado.vista.enPartida}
        <p class="ayuda" role="status">Cargando la partida…</p>
      {:else}
        <SalaEspera {estado} vista={estado.vista} jugadorId={estado.jugadorId} />
      {/if}
    {:else}
      <Inicio {estado} />
    {/if}
  </div>
</main>

<style>
  .columna-mesa {
    max-width: var(--ancho-mesa);
  }

  /* La mesa ocupa justo el alto de la ventana, sin scroll de la página. */
  .pagina-mesa {
    height: 100dvh;
    padding-block: var(--espacio-2);
    padding-left: var(--espacio-2);
  }

  .pagina-mesa:not(:has(:global(.panel-lateral))) {
    padding-right: var(--espacio-2);
  }

  .pagina-mesa .columna-mesa {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr);
    height: 100%;
    min-height: 0;
  }

  .aviso-conexion {
    position: sticky;
    top: 0;
    z-index: 10;
  }

  .banner {
    padding: var(--espacio-3) var(--espacio-4);
    background: var(--color-aviso-fondo);
    color: var(--color-aviso-texto);
    border-bottom: 2px solid var(--color-aviso-borde);
    box-shadow: var(--sombra-banner);
    font-size: var(--texto-s);
    font-weight: 600;
    text-align: center;
    overflow-wrap: anywhere;
    animation: aparecer var(--transicion);
  }

  @keyframes aparecer {
    from {
      opacity: 0;
    }
  }
</style>
