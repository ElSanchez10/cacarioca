import { defaultServerConditions } from 'vite';
import { defineProject } from 'vitest/config';

const condiciones = ['source', ...defaultServerConditions];

export default defineProject({
  resolve: { conditions: condiciones },
  ssr: { resolve: { conditions: condiciones } },
  test: {
    name: 'server',
    environment: 'node',
  },
});
