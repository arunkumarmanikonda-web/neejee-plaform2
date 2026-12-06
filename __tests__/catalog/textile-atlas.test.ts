import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {sareeVocabulary} from '../../lib/saree-vocabulary';
import credits from '../../lib/textile-atlas-credits.json';

test('each textile has its own real photograph and attribution',()=>{
  const ids=sareeVocabulary.map(term=>term.id);
  assert.deepEqual(Object.keys(credits).sort(),[...ids].sort());
  const sources=Object.values(credits).map(credit=>credit.source);
  assert.equal(new Set(sources).size,ids.length);
  for (const id of ids) {
    const credit=credits[id as keyof typeof credits];
    assert.ok(credit.title && credit.license && credit.source.startsWith('https://'));
    assert.equal(readFileSync('public/textile-atlas/'+id+'.webp').toString('ascii',8,12),'WEBP');
  }
});
