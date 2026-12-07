# Cacarioca

Carioca, el rummy chileno de tríos y escalas, para jugar con amigos desde el navegador, en el celular o el computador. De 2 a 6 personas por sala; no hay bots.

## Cómo jugar

### Entrar a una sala

1. Quien crea la sala escribe su nombre y pulsa «Crear sala»: queda como anfitrión.
2. Comparte el enlace de invitación (o el código de 5 caracteres) con el resto, que entra con «Unirse».
3. En la sala de espera se ven los jugadores, las opciones y el chat. Cuando hay al menos 2, el anfitrión pulsa «Iniciar». Empieza quien sigue al anfitrión.

Si se recarga la página o se corta la conexión, se vuelve al mismo asiento.

### Reglas

Se juega con baraja inglesa y comodines: 2 barajas y 4 comodines (108 cartas) hasta 4 jugadores, y 3 barajas y 6 comodines (162) con 5 o 6. En las rondas de escala de 13 (sucia y real) el mazo va sin comodines. Una partida tiene 9 rondas (8 si el anfitrión quita la de 3 escalas); en cada una se reparten 12 cartas a cada jugador y se da vuelta una para abrir el pozo.

**Contratos.** Cada ronda pide bajar exactamente estas combinaciones:

| Ronda | Contrato           |
| ----- | ------------------ |
| 1     | 2 tríos            |
| 2     | 1 trío y 1 escala  |
| 3     | 2 escalas          |
| 4     | 3 tríos            |
| 5     | 2 tríos y 1 escala |
| 6     | 1 trío y 2 escalas |
| 7     | 3 escalas          |
| 8     | Escala sucia       |
| 9     | Escala real        |

**Combinaciones.**

- **Trío:** 3 o más cartas del mismo número, de cualquier palo. Al bajarse lleva exactamente 3; la cuarta se acomoda en un turno siguiente.
- **Escala:** 4 o más cartas seguidas del mismo palo, sin repetir número y con un máximo de 13. Al bajarse lleva exactamente 4; las demás se acomodan en turnos siguientes. Es circular: el As une la K con el 2, así que Q-K-A-2 vale.
- **Comodín:** uno como máximo por combinación. Ocupa un número fijo y lo conserva; si en una escala puede ir en cualquiera de las dos puntas, quien se baja elige cuál. Un comodín bajado no se puede recuperar.
- Dos escalas del mismo palo valen como dos, aunque se toquen.
- **Escala sucia** (ronda 8): las 13 cartas del As a la K, de cualquier palo y sin comodines.
- **Escala real** (ronda 9): las 13 cartas del As a la K, de un solo palo y sin comodines.
- En esas dos rondas se reparten 12 cartas: la robada completa la 13.ª y quien se baja con su escala sale y gana la ronda en ese momento.

**Turno.** Primero se roba la carta de arriba del mazo o del pozo; quien ya se bajó solo roba del mazo (del pozo únicamente si el mazo no alcanza). Después:

- **Bajarse:** se bajan juntas todas las combinaciones del contrato, ni más ni menos. No se puede en el primer turno propio de la ronda. La mesa ofrece «Armar mi contrato» cuando la mano alcanza.
- **Acomodar:** quien ya se bajó, desde su turno siguiente, puede dejar cartas en cualquier juego de la mesa, propio o ajeno.
- **Botar:** se deja una carta en el pozo y termina el turno. Un comodín no se bota, salvo que sea lo único que queda en la mano.

Si el mazo se acaba, se rebaraja el pozo menos su carta de arriba. Si vuelve a acabarse después de rebarajarlo 2 veces, la ronda termina sin ganador.

**Fin de ronda y puntaje.** La ronda termina cuando alguien se queda sin cartas, al botar o al acomodar la última. Quien sale suma 0; los demás suman lo que les queda en la mano: del 2 al 9, su número; 10, J, Q y K, 10; el As, 20; el comodín, 30. Tras la última ronda gana quien tiene menos puntos; en empate, quien ganó más rondas.

**Tiempo.** Por defecto el turno no tiene límite. Si el anfitrión elige un tiempo y a alguien se le acaba, o si quien tiene el turno se desconecta (20 segundos, contados tras 8 de gracia para que cambiar de app en el teléfono no lo saque), el servidor roba del mazo y bota por él la carta que más puntos vale (nunca un comodín si tiene otra); no se baja ni acomoda. Entre rondas hay una pausa de 10 segundos con el resultado a la vista; «Siguiente ronda» la salta.

### En la mesa

- La mesa cabe en la pantalla sin bajar: arriba la barra con la ronda, el contrato y el turno; luego los rivales, el mazo y el pozo, los juegos bajados y, abajo, tu contrato, tu mano y los botones.
- 💬 abre el chat (con un contador de mensajes sin leer); en pantallas anchas queda abierto al costado. «⋯» tiene el código de la sala, el sonido, el marcador y «Salir de la partida».
- Toca el mazo o el pozo para robar.
- Al empezar cada ronda se ve el reparto: las cartas llegan una a una.
- Sobre tu mano están las bandejas de tu contrato («Trío 1», «Escala 1»…), con un hueco por carta. Elige cartas y toca la bandeja (en el computador también puedes arrastrarlas). Tocar una carta del bloque la devuelve a la mano; «✕» devuelve todas las de la bandeja, tras confirmar con «¿Vaciar?». La bandeja se pone verde con «✓ Listo» cuando forma lo que pide; con todas listas, «Bajarme» se habilita. Nadie más ve tus bandejas hasta que te bajas.
- «Armar» llena las bandejas si tu mano ya alcanza.
- Con una sola carta elegida, «Botar» (o tocar el pozo) la bota. Si ya te bajaste, los juegos donde cabe se iluminan: toca «Aquí», «◀ Inicio» o «Final ▶» para acomodarla.
- «Por número» y «Por palo» ordenan tu mano. Si no cabe en una fila, las cartas se enciman en dos.
- Todo se puede hacer con el teclado: Tab para moverse y Enter o Espacio para elegir.

### Opciones de la sala

Solo el anfitrión las cambia, en la sala de espera:

| Opción             | Qué hace                                                        |
| ------------------ | --------------------------------------------------------------- |
| Tiempo de turno    | Sin límite (por defecto), 15, 30 o 60 segundos                  |
| Ronda de 3 escalas | Se juega (por defecto) o se salta: la partida queda en 8 rondas |

### Entre partidas

- Al terminar, cada jugador puede pulsar «Jugar otra vez». Cuando aceptan todos los de la sala, empieza otra partida, y la abre quien sigue al ganador anterior.
- La sala tiene chat con emojis rápidos.
- El anfitrión puede expulsar a un jugador desde la sala de espera.

## Cómo ejecutarlo

### Requisitos

- Node 24 (ver `.nvmrc`).
- Para las pruebas de navegador, Chromium de Playwright: `npx playwright install chromium` (una vez).

### Comandos

| Comando                | Descripción                                                                    |
| ---------------------- | ------------------------------------------------------------------------------ |
| `npm install`          | Instala las dependencias de todos los paquetes                                 |
| `npm run dev`          | Servidor (:3000) y cliente (:5173) en paralelo; abrir http://localhost:5173    |
| `npm run build`        | Compila engine, shared, server y client                                        |
| `npm start`            | Sirve la compilación de producción en http://localhost:3000 (`PORT` la cambia) |
| `npm test`             | Pruebas con Vitest: motor, contratos, servidor y cliente                       |
| `npm run typecheck`    | Verifica los tipos de todos los paquetes                                       |
| `npm run lint`         | Revisa el código con ESLint                                                    |
| `npm run format`       | Formatea el código con Prettier                                                |
| `npm run format:check` | Comprueba el formato sin modificar archivos                                    |
| `npm run test:e2e`     | Salas por red y en el navegador contra el build (correr `npm run build` antes) |

Para jugar en la red local, se corre `npm run build && npm start` y los demás abren `http://<ip-de-tu-equipo>:3000`.

### Despliegue en Render

`render.yaml` describe un Web Service de Node: compila con `npm ci --include=dev && npm run build`, arranca con `npm start` y comprueba `/health`. Para crearlo, en Render: **New → Blueprint** y elegir este repositorio. Cada push a `main` se despliega cuando pasa el CI.

- Las salas viven en memoria: un reinicio o un despliegue nuevo cierra las partidas en curso.
- Debe correr en una sola instancia, porque los jugadores de una sala tienen que llegar al mismo proceso.
- En el plan gratuito el servicio se duerme tras unos 15 minutos sin visitas y tarda cerca de un minuto en despertar.

## Estructura

```
packages/
  engine/   # reglas del juego, código puro sin Node ni DOM
  shared/   # tipos y contratos zod compartidos entre servidor y cliente
  server/   # servidor Express + Socket.IO con las salas en memoria
  client/   # cliente Svelte 5 + Vite
e2e/        # pruebas por red y en el navegador contra el build del servidor
docs/       # documentación
```

- [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md): cómo está armado el juego.
