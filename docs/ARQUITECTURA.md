# Arquitectura de Cacarioca

Cacarioca es un juego de cartas en tiempo real con **servidor autoritativo**: el cliente envía intenciones («botar esta carta») y dibuja lo que el servidor le manda. Las reglas viven en un solo lugar, el motor, y ni el servidor ni el cliente las repiten.

## Paquetes

Monorepo con npm workspaces:

| Paquete | Qué contiene | Depende de |
| --- | --- | --- |
| `packages/engine` (`@cacarioca/engine`) | Reglas puras: estado, acciones, reducer, vistas por jugador y RNG con semilla. Sin Node, DOM ni red | — |
| `packages/shared` (`@cacarioca/shared`) | Contratos de Socket.IO (eventos, respuestas, `VistaSala`) y esquemas zod de todo lo que envía el cliente. Reexporta los tipos del motor | engine |
| `packages/server` (`@cacarioca/server`) | Express + Socket.IO: salas en memoria, sesiones, temporizadores y chat. Sirve también el cliente compilado | engine, shared |
| `packages/client` (`@cacarioca/client`) | Svelte 5 + Vite: pantallas, animaciones y sonido. No decide reglas | shared |
| `e2e` (`@cacarioca/e2e`) | Clientes de prueba por red y pruebas de Playwright contra el build del servidor | shared |

Cada librería exporta una condición `source` que apunta a `src/index.ts`. TypeScript, Vite, Vitest y tsx la usan, así que desarrollo, pruebas y tipos no necesitan compilar antes. El build (`tsconfig.build.json`) consume `dist` y por eso compila en orden: engine → shared → server → client.

## Motor

Reglas puras de la Carioca, sin Node, DOM ni red:

- **Mazo** (`mazo.ts`): baraja inglesa con 2 comodines por baraja; 2 barajas (108 cartas) hasta 4 jugadores y 3 (162) con 5 o 6. Cada carta tiene un id único aunque se repita. `crearMazo(barajas, false)` lo arma sin comodines, para las rondas de escala de 13.
- **Rondas** (`rondas.ts`): los contratos de las 9 rondas como datos (`CONTRATOS`), con cuántos tríos y escalas pide cada una; la 8 y la 9 piden una escala de 13 (`larga`: sucia o real, que forma `formarLarga`). Cada partida guarda en `contratos` sus rondas: todas o, con `tresEscalas: false`, sin la de 3 escalas (`contratosDePartida`); `contratoActual` da el de la ronda en curso. También `REBARAJADAS_MAXIMAS`.
- **Combinaciones** (`combinaciones.ts`), sin estado de partida:
  - `formarTrio`: 3 o más cartas del mismo número, de cualquier palo;
  - `formarEscala`: de 4 a 13 cartas seguidas del mismo palo, sin repetir número; es circular (Q-K-A-2 vale) y se valida probando cada número de inicio. Se guarda como palo, número de inicio y cartas en orden; `numerosDe` da el número de cada una;
  - un comodín como máximo por combinación; ocupa un número fijo y, si cabe en las dos puntas, `punta` elige cuál (por defecto, arriba);
  - `extender` agrega una carta a un trío o a una punta de una escala, y `dondeCaben` lista en qué juego y punta cabe cada carta.
- `iniciarPartida({ jugadores, semilla })` crea la partida con los jugadores en orden y un RNG sfc32 con semilla: la misma semilla da la misma partida. Admite de 2 a 6 jugadores.
- `repartirRonda(jugadores, ronda, rng, comodines)` baraja (sin comodines en las rondas de escala de 13), da 12 cartas a cada uno y abre el pozo con una carta que no sea comodín. La ronda 1 la empieza el primero de la lista y cada ronda siguiente, el que sigue.
- `aplicar(estado, jugadorId, accion)` es el reducer. Devuelve un `Resultado`: `{ ok: true, valor: { estado, eventos } }` o `{ ok: false, error }` con un `CodigoError`. Nunca modifica lo que recibe y cada acción aceptada sube la versión en 1.
- **Turno:** primero se roba (`robar_mazo` o `robar_pozo`, solo la carta de arriba; quien ya se bajó no roba del pozo salvo que el mazo no alcance) y después se juega:
  - `bajarse { grupos }`: el contrato exacto de la ronda, con tríos de 3 cartas y escalas de 4 (salvo la de 13), nunca en el primer turno propio;
  - `acomodar { cartaId, juegoId, punta? }`: solo quien ya se bajó, desde su turno siguiente, en cualquier juego de la mesa;
  - `botar { cartaId }`: termina el turno. Un comodín solo se bota si es lo único que queda en la mano.
- **Mazo agotado:** se rebaraja el pozo menos su carta de arriba. Si se acaba después de rebarajarlo `REBARAJADAS_MAXIMAS` veces, la ronda se cierra sin ganador y todos suman su mano.
- **Fin de ronda:** quien se queda sin cartas (al botar, acomodar o bajarse) gana la ronda y suma 0; los demás suman su mano (`puntaje.ts`: 2–9 su número; 10, J, Q y K valen 10; As 20; comodín 30). La fase pasa a `ronda_terminada` hasta que llega `siguiente_ronda`, que reparte la ronda siguiente. Tras la última, la fase es `terminada` y gana quien tiene menos puntos; en empate, quien ganó más rondas.
- **Fases** como unión discriminada: `jugando`, `ronda_terminada` (con `ganadorId`, `null` si nadie salió) y `terminada` (con `ganadorId`).
- **Eventos** públicos (`robo_mazo`, `robo_pozo`, `rebarajado`, `bajo`, `acomodo`, `boto`, `turno`, `fin_ronda`, `nueva_ronda` y `fin_partida`). Solo llevan cartas que quedan a la vista (la robada del pozo, la botada, la acomodada y los juegos bajados) y alimentan los anuncios y las animaciones del cliente.
- `vistaPara(estado, jugadorId)` arma lo que ve cada jugador: su mano, cuántas cartas tienen los demás, si se bajaron y sus puntos, la carta de arriba del pozo, cuántas quedan en el mazo, la ronda con su contrato, los juegos bajados, de quién es el turno, qué puede hacer (`puedeRobarMazo`, `puedeBajarse`, etc.), dónde cabe cada carta (`acomodos`) y los resultados de cada ronda. Nunca incluye manos ajenas ni el mazo.
- `buscarBajada(mano, contrato)` busca en una mano los grupos mínimos que cumplen el contrato; lo usan las pruebas y la mesa.
- `accionAutomatica(estado)`: lo que se juega por quien no actúa a tiempo. En un turno roba del mazo (o del pozo si el mazo no alcanza) y bota la carta que más puntos vale, nunca un comodín si hay otra; no se baja ni acomoda. Entre rondas reparte la siguiente.

## Servidor

- **Registro de salas** (`src/salas/registro.ts`): salas en memoria, con un código de 5 caracteres sin ambiguos. Cada sala guarda:
  - los jugadores, en orden de entrada; el primero es el anfitrión;
  - la partida en curso, las opciones y los votos de revancha;
  - los últimos 50 mensajes del chat.

  Todas sus operaciones son síncronas: entre leer y guardar la partida no se procesa otra acción.
- **Sockets** (`src/salas/sockets.ts`):
  - cada evento del cliente se valida con su esquema zod antes de llegar al handler;
  - un error inesperado responde `ERROR_INTERNO` sin detener el servidor.
- **Versión:** cada acción lleva la versión de la vista con la que se decidió. Si quedó vieja, el servidor responde `VERSION_DESACTUALIZADA` y reenvía la vista.
- **Difusión** tras cada acción:
  1. `partida:eventos` a la sala;
  2. `partida:vista` a cada jugador, por una room con su id;
  3. mientras la partida sigue, `partida:temporizador`; si terminó la última ronda, `sala:estado` con la sala de vuelta en la espera y la revancha abierta.
- **Tiempos** con un reloj inyectable (`src/reloj.ts`), para probarlos sin esperas reales:
  - quien pierde la conexión sigue como conectado durante 8 s de gracia; si vuelve antes, nadie recibe aviso (cambiar de app en el teléfono corta la conexión);
  - el turno dura lo que elige la sala (por defecto, sin límite: sin temporizador), o 20 s si quien debe actuar está desconectado; al vencer, se aplica la acción automática (robar del mazo y botar), hasta que pase el turno o se cierre la ronda;
  - entre rondas corre una pausa de 10 s con el marcador a la vista; al vencer se reparte la ronda siguiente (cualquier jugador puede pedirla antes con `siguiente_ronda`);
  - en la sala de espera, el asiento de un desconectado se reserva 60 s;
  - una sala en la que ningún jugador envía nada durante 10 minutos se elimina (las acciones automáticas no cuentan).
- **Sesión:** al entrar, el cliente recibe un token. `sala:reconectar` con ese token recupera el asiento, la vista y el chat. Una conexión nueva reemplaza a la anterior. Al volver a la pestaña sin conexión, el cliente reintenta al tiro (`conexion.ts`), y el aviso «Sin conexión» aparece solo si el corte dura más de 2 s.

### Contrato de Socket.IO

Definido en `packages/shared/src/salas.ts`. Las acciones del cliente llevan siempre una función de respuesta.

| Cliente → servidor | Para qué |
| --- | --- |
| `sala:crear`, `sala:unirse`, `sala:reconectar`, `sala:salir` | Entrar y salir de una sala |
| `sala:opciones`, `sala:expulsar` | Solo el anfitrión, en la sala de espera |
| `partida:iniciar` | Solo el anfitrión |
| `sala:revancha` | Votar «Jugar otra vez» |
| `partida:accion` | `{ version, accion }` |
| `chat:enviar` | Hasta 200 caracteres en una línea, 3 mensajes cada 5 s por jugador |

| Servidor → cliente | Para qué |
| --- | --- |
| `sala:estado` | `VistaSala`: jugadores, anfitrión, opciones y votos |
| `partida:vista` | Vista personal de la partida |
| `partida:eventos` | Hechos de la última acción |
| `partida:temporizador` | Tiempo restante de quien debe actuar |
| `partida:cancelada` | Alguien salió en plena partida |
| `jugador:desconectado`, `jugador:reconectado` | Avisos de conexión |
| `chat:historial`, `chat:mensaje` | Chat |
| `sala:cerrada`, `sala:expulsado`, `sesion:reemplazada` | La conexión dejó de estar en la sala |

## Cliente

- `EstadoSala` (`sala.svelte.ts`) y `EstadoPartida` (`partida.svelte.ts`) son clases con runas de Svelte 5 que escuchan el socket y exponen el estado a los componentes.
- **Cola de animaciones** (heredada de UNEonline; la mesa de la Carioca no registra animador, así que cada vista se aplica al llegar y anima con transiciones de Svelte):
  - los eventos de cada acción se animan en orden y la vista del servidor se aplica al terminar;
  - con dos lotes o más esperando, se aplican sin animar;
  - con movimiento reducido o con la pestaña oculta no se anima nada.

  El sonido (`sonido.svelte.ts`) se sintetiza con Web Audio.
- **Pantallas:** `Inicio` → `SalaEspera` → `Mesa`. Las elige `App.svelte` según la sala y la partida.
- **Mesa** (`Mesa.svelte`): una grilla del alto de la ventana (`App.svelte` quita el scroll de la página); solo la zona de juegos se desplaza si se llena. En celular horizontal pasa a dos columnas: la mesa a la izquierda y la zona propia a la derecha.
  - barra con la ronda, el contrato y de quién es el turno, con su tiempo; el botón del chat abre `PanelChat.svelte` (al costado desde 1100 px) y «⋯» abre un menú con el código, el sonido, el marcador y la salida;
  - rivales (`Rival.svelte`) en fichas compactas con su cantidad de cartas, si se bajaron y sus puntos;
  - mazo y pozo: se tocan para robar y, con una carta elegida, el pozo la bota;
  - últimas jugadas;
  - juegos de la mesa agrupados por jugador (`Juegos.svelte`); con una carta elegida, los juegos donde cabe se iluminan con un botón por punta y los demás se atenúan;
  - la mano (`Mano.svelte`), que se ordena por número o por palo; las cartas se enciman para caber en el ancho y pasan a dos filas cuando en una quedarían muy tapadas;
  - bloques del contrato (`Bloques.svelte`, lógica en `bloques.ts`): una bandeja por cada trío y escala de la ronda, sobre la mano, con un hueco por carta. Se llenan eligiendo cartas y tocando la bandeja, arrastrándolas o con «Armar mi contrato» (la `bajada` de la vista). Cada bloque se valida con `formarTrio` o `formarEscala` del motor, reexportados por `shared`, y con su largo exacto (3 o 4), y se marca en verde con «✓ Listo». «Bajarme» se habilita cuando además `validarBajada` acepta los grupos; si no, se dice qué falta. Si el comodín de una escala cabe en las dos puntas, se elige cuál. Tocar una carta de la bandeja la devuelve a la mano, y «✕» vacía la bandeja tras confirmar. Los bloques viven solo en el navegador;
  - reparto animado al empezar cada ronda (cartas de la mano, dorsos de los rivales y luego el pozo), solo si nadie robó todavía, para no repetirlo al reconectarse;
  - `FinRonda.svelte`: entre rondas, el resultado en una capa encima de la mesa con los puntos; al terminar, el ganador, el marcador y la revancha;
  - `Marcador.svelte`: las rondas de la partida (`vista.contratos`) con su contrato y los puntos de cada jugador.
- **Cartas** (`Carta.svelte`): baraja inglesa con el estilo de Carecaca (fondo crema, índice en dos esquinas, palo al centro), comodín con un retrato (`assets/comodin.webp`) y dorso de Carioca en azul y rojo con un rombo y una «C». Variante mini para la mesa y los rivales. Los estados (elegida, cabe aquí, no disponible) llevan una marca o un rayado además del color.
- **Paleta:** tapete azul profundo y acento rojo, con tokens en `:root` (`app.css`). El texto cumple contraste AA sobre el tapete y sobre las cartas.
- **Movimiento:** las cartas entran y se reordenan con transiciones de Svelte. `movimiento.ts` las deja en 0 ms si el sistema pide reducir el movimiento.
- **Accesibilidad:**
  - foco visible y controles de al menos 44 px;
  - toda la mesa se usa con el teclado;
  - cada carta y cada juego tiene nombre accesible («7 de corazones», «Trío de 7 de Ana», «Escala de corazones del 4 al 8 de Beto»);
  - las jugadas se anuncian en una región `aria-live`.

## Pruebas

| Dónde | Qué |
| --- | --- |
| `packages/engine` | Unitarias de cada regla; propiedades con fast-check (acciones al azar, válidas o no, no rompen los invariantes ni modifican el estado recibido); 500 partidas simuladas de 2 a 6 jugadores con un jugador automático de prueba que juegan todas las rondas comprobando los invariantes tras cada acción |
| `packages/shared` | Esquemas zod |
| `packages/server` | Registro de salas y sockets reales contra un servidor en un puerto libre, con reloj falso |
| `packages/client` | Componentes (cartas, mesa, fin de ronda), textos y estado con jsdom, @testing-library/svelte y un socket falso |
| `e2e/src` | Clientes por red contra el build (`mesa.ts`, con un jugador automático mínimo):<br>• arman la sala, cambian opciones, chatean, inician y cancelan;<br>• juegan partidas completas de 9 rondas con 2, 4 y 6 jugadores;<br>• se reconectan a mitad de ronda y dejan vencer un turno;<br>• terminan la partida y juegan la revancha.<br>En cada mensaje se comprueba que no llegue ninguna carta ajena ni del mazo, que las cantidades cuadren y que todos vean la misma mesa |
| `e2e/navegador` | Playwright con Chromium:<br>• dos navegadores, uno a 360 px, arman la sala, chatean y pasan a la mesa;<br>• a 360×740, con mouse y solo con teclado, una jugadora roba, arma dos tríos, se baja, bota y acomoda, y un rival por red lo ve, sin desplazamiento horizontal ni vertical |

`npm test` corre las cuatro primeras; `npm run test:e2e`, las de `e2e` (requiere `npm run build`).

## CI

`.github/workflows/ci.yml`:

- **`calidad`:** `npm ci`, lint, formato, typecheck, pruebas y build.
- **`e2e`:** después de `calidad`, instala Chromium de Playwright, compila y corre las pruebas por red y de navegador.
