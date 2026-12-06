import test from 'node:test';
import assert from 'node:assert/strict';
import {buildGallery,galleryFamily,gallerySize,readDirection,readFeaturePhotos,chooseLook} from '../../lib/ai-photo-studio/gallery-plan';
import {parseReview} from '../../lib/ai-photo-studio/gallery-review';
const originals=['body','saree-pallu.jpg','border','buti'];
const direction=readDirection({look:'interior',alternate:'studio',detail:[4,-1,'wrong']});
const features=readFeaturePhotos([{url:'buti',label:'Motif or buti',note:'Small repeat'}, {url:'outside',label:'Colour'}], originals);
test('four source photos produce eight distinct saree views with feature detail and stable identity',()=>{
  assert.equal(features.length,1);assert.deepEqual(direction.detail,[4]);
  const plan=buildGallery({version:1,family:'saree',features,direction},'SAREE_ON_MODEL',originals,8);
  assert.equal(new Set(plan.map(s=>s.label)).size,8);
  assert.equal(plan[0].sceneType,'hero');
  assert.equal(plan.find(s=>s.label==='Motif close-up')!.refs[1],'buti');
  assert.ok(plan.every(s=>s.refs[0]==='body' && !s.refs.includes('outside')));
  assert.match(plan.find(s=>s.label==='Seated drape')!.composition,/lived-in interior/);
});
test('assortments adapt to source coverage and editorial feedback',()=>{
  for(const name of ['women/sarees','women/suit-sets','unstitched dress material']) {
    const family=galleryFamily(name);
    assert.deepEqual([1,2,4].map(n=>gallerySize(family,n)),[6,7,8]);
    assert.equal(buildGallery({version:1,family,direction,features:[]},'KURTA_ON_MODEL',originals,8).length,8);
  }
  assert.deepEqual([1,2,4].map(n=>gallerySize(galleryFamily('table lamps'),n)),[4,5,6]);
  assert.equal(chooseLook(direction,Array.from({length:4},()=>({look:'studio',sceneNote:'',decision:'APPROVED'}))),'studio');
});
test('review withholds mismatched scenes and prevents an unchecked close-up from becoming the cover',()=>{
  const candidates=[{id:'hero',url:'1',label:'full',sceneType:'hero'},{id:'macro',url:'2',label:'edge',sceneType:'detail'}];
  const review=parseReview({cover:2,images:[{number:1,framing:'whole',sourceMatch:true,sameProduct:true,verdict:'recommend',reason:'Faithful colour'},{number:2,framing:'detail',verdict:'check',reason:'Border changed'}]},candidates);
  assert.equal(review.cover,'hero');assert.equal(review.items[1].verdict,'check');
  assert.throws(()=>parseReview({images:[{number:1,sourceMatch:true,sameProduct:true,verdict:'recommend'}]},candidates));
});
test('cover selection follows the observed framing even when a planned lifestyle view is a close-up',()=>{
  const candidates=[
    {id:'pleats',url:'1',label:'Pleats in motion',sceneType:'lifestyle'},
    {id:'pallu',url:'2',label:'Pallu spread',sceneType:'lifestyle'},
  ];
  const images=[
    {number:1,sourceMatch:true,sameProduct:true,verdict:'recommend',framing:'detail'},
    {number:2,sourceMatch:true,sameProduct:true,verdict:'recommend',framing:'whole'},
  ];
  assert.equal(parseReview({cover:1,images},candidates).cover,'pallu');
  assert.equal(parseReview({cover:null,images},candidates).cover,null);
  assert.equal(parseReview({cover:1,images:[images[0],{...images[1],framing:'partial'}]},candidates).cover,null);
});
test('assigned colour and running border apply to every shot and override the pallu upload slot',()=>{
  const urls=['product-body.jpg','product-pallu.jpg','edge.jpg','product-blouse.jpg'];
  const anchors=readFeaturePhotos([{url:urls[3],label:'Colour',note:'Deep muted copper'},
    {url:urls[1],label:'Border or edge',note:'Runs lengthwise'}],urls);
  const plan=buildGallery({version:1,family:'saree',features:anchors,direction},'SAREE_ON_MODEL',urls,8);
  assert.equal(plan.length,8);
  assert.ok(plan.some(view=>view.label==='Running border along the drape'));
  assert.ok(plan.every(view=>view.composition.includes('Reference '+(view.refs.indexOf(urls[3])+1)+' (Colour)') && view.composition.includes('Runs lengthwise')));
});

test('a visually attractive but unsupported end panel cannot enter the published selection',()=>{
  const candidates=[{id:'front',url:'1',label:'Full drape',sceneType:'hero'},{id:'edge',url:'2',label:'Shoulder',sceneType:'detail'}];
  const images=[{number:1,sourceMatch:true,sameProduct:true,verdict:'recommend',framing:'whole'},
    {number:2,sourceMatch:true,sameProduct:false,verdict:'recommend',framing:'whole'}];
  const review=parseReview({cover:2,images},candidates);
  assert.equal(review.cover,'front');
  assert.equal(review.items[1].verdict,'check');
  assert.equal(parseReview({cover:1,images:[{...images[0],sourceMatch:undefined},images[1]]},candidates).cover,null);
});
