import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { validatePack } from '../js/entertainment.js';
import { RULES_DOCUMENT } from '../js/rules.js';
import { PROCEDURES_DOCUMENT } from '../js/procedures.js';
import { GARMIN_ARTICLES } from '../js/data/garmin-guides.js';
import { WATERMAKER_MANUAL } from '../js/data/watermaker-guide.js';

const root = new URL('../', import.meta.url);
const pack = validatePack(JSON.parse(await readFile(new URL('js/data/entertainment-pack.json', root), 'utf8')));
const curated = validatePack(JSON.parse(await readFile(new URL('js/data/curated-jokes.json', root), 'utf8')));
if (!curated.items.every(item => item.category === 'jokes' && item.jokeType) ||
    !isDeepStrictEqual(pack.items.filter(item => item.category === 'jokes'), curated.items))
  throw new Error('Published jokes differ from the reviewed, categorised source collection. Republish before building.');
const pdf = await readFile(new URL(RULES_DOCUMENT.file, root));
if (createHash('sha256').update(pdf).digest('hex') !== RULES_DOCUMENT.sha256)
  throw new Error('Rules PDF differs from the reviewed searchable text. Review and re-extract before publishing.');

for (const doc of [PROCEDURES_DOCUMENT.plan, PROCEDURES_DOCUMENT.flowChart]) {
  const file = await readFile(new URL(doc.file, root));
  if (createHash('sha256').update(file).digest('hex') !== doc.sha256)
    throw new Error(`Official procedure PDF changed (${doc.file}). Re-run tools/extract-procedures.py before publishing.`);
}
const procCount = PROCEDURES_DOCUMENT.plan.procedures.length;
for (const manual of [...GARMIN_ARTICLES.map(article => article.manual), WATERMAKER_MANUAL]) {
  const file = await readFile(new URL(manual.file, root));
  if (createHash('sha256').update(file).digest('hex') !== manual.sha256)
    throw new Error(`Equipment manual changed (${manual.file}). Review the guide and update its source record before publishing.`);
}
console.log(`Validated ${pack.items.length} entertainment items, ${RULES_DOCUMENT.pages.length} rules pages and ${procCount} official procedures.`);
