import { NOMBRE_JUEGO } from '@cacarioca/shared';
import { crearServidor } from './app.js';
import { PORT } from './config.js';

const { servidorHttp } = crearServidor();

servidorHttp.listen(PORT, () => {
  console.log(`${NOMBRE_JUEGO} corriendo en http://localhost:${PORT}`);
});
