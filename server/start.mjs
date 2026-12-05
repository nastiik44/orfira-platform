// Production entrypoint. HTTPS terminates at the hosting provider/reverse proxy.
import './env.mjs';
import {access} from 'node:fs/promises';
import path from 'node:path';
import {ROOT} from './env.mjs';
process.env.NODE_ENV='production';
process.env.HOST ||= '0.0.0.0';
try{await access(path.join(ROOT,'dist','index.html'))}catch{console.error('Сначала выполните npm run build.');process.exit(1)}
await import('./index.mjs');
