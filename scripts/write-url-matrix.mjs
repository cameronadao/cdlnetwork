import { writeFile } from 'node:fs/promises';
import { makeMatrix } from './locale-routes.mjs';

const { entries } = await makeMatrix();
const lines = ['# Matrice des URL 2027', '',
  'Générée par `node scripts/write-url-matrix.mjs`. Les identifiants historiques restent acceptés. Une cellule vide indique une langue non disponible.', '',
  '| Type | FR | EN | Source historique |', '| --- | --- | --- | --- |'];
for (const entry of entries) {
  const code = value => value ? '`'+value+'`' : '—';
  const legacy = entry.id ? '/product.html?id='+entry.id : [...new Set(Object.values(entry.files))].join(', ');
  lines.push('| '+entry.kind+' | '+code(entry.routes.fr)+' | '+code(entry.routes.en)+' | '+code(legacy)+' |');
}
await writeFile('docs/2027-url-matrix.md',lines.join('\n')+'\n');
