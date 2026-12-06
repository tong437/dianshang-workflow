import { loadEnvFile } from 'node:process';
import { createWorkbenchServer } from './index.js';
import { createBuyinService } from './buyin.js';

try {
  loadEnvFile(new URL('../.env', import.meta.url));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

const port = Number(process.env.PORT || 4173);
const buyin = createBuyinService();
const server = createWorkbenchServer({ buyin });
server.listen(port, '127.0.0.1', () => {
  console.log(`Local workbench: http://127.0.0.1:${port}/`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    server.close();
    void buyin.close().catch(() => {});
  });
}
