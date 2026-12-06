import test from 'node:test';
import assert from 'node:assert/strict';
import { recommendedPhotoIds } from '../../lib/ai-photo-studio/selection';

test('a reviewed cover leads and rejected, unknown and uncertain views stay out',()=>{
  const variants=['detail','standing','old','warm'].map(id=>({id,decision:id==='old'?'REJECTED':'PENDING'}));
  const items=['detail','standing','old','warm','untested','detail'].map(id=>({id,verdict:id==='warm'?'check':'recommend'}));
  const review={status:'complete',cover:'standing',items};
  assert.deepEqual(recommendedPhotoIds(review,variants),['standing','detail']);
  assert.deepEqual(recommendedPhotoIds({...review,status:'unavailable'},variants),[]);
  assert.deepEqual(recommendedPhotoIds({...review,cover:'old'},variants),['detail','standing']);
});
