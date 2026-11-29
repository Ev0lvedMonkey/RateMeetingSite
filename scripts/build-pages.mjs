import { cpSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve('.');
const dist = resolve('dist');

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });

const include = ['index.html', 'styles', 'scripts', 'functions'];
for (const item of include) {
  const src = resolve(root, item);
  const dest = resolve(dist, item);
  if (existsSync(src)) {
    cpSync(src, dest, { recursive: true });
  }
}

console.log('Pages build output created at dist/');
