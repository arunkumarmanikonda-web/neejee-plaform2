import test from 'node:test';
import assert from 'node:assert/strict';
import {buildGallery,readDirection,type GallerySpec} from '../../lib/ai-photo-studio/gallery-plan';
import {buildFullPrompt} from '../../lib/ai-photo-studio/preserve-prompts';
import {correctionJobId,planCorrectionShots} from '../../lib/ai-photo-studio/correction-proof';
import {parseReview} from '../../lib/ai-photo-studio/gallery-review';
import {recommendedPhotoIds} from '../../lib/ai-photo-studio/selection';

const refs=['body.jpg','cotton-pallu.jpg','lengthwise-edge.jpg'];
const note='Body edges are plain. Keep zari on the pallu only.';
const spec:GallerySpec={version:1,family:'saree',direction:readDirection(null),
  features:[{url:refs[1],label:'Border or edge',note:'Pallu trim only'}],correction:{targetCount:8}};
const plan=buildGallery(spec,'SAREE_ON_MODEL',refs,8);
test('pallu-only trim survives every scene without implying trim on the long edges',()=>{
  for (const view of plan) {
    const prompt=buildFullPrompt({strategyKey:'SAREE_ON_MODEL',composition:view.composition,regenerationFeedback:note});
    assert.ok(prompt.indexOf(note)>=0 && prompt.indexOf(note)<prompt.indexOf('Scene to compose'));
    assert.doesNotMatch(prompt,/motif on both selvedges|lengthwise border following the drape continuously/);
    assert.ok(view.refs.includes(refs[1]));
  }
  assert.ok(plan.some(x=>x.label==='Pallu spread'));
});
test('a corrected eight-view job releases just one render and retains seven unsubmitted shots',()=>{
  const shots=planCorrectionShots('job',plan,true);
  assert.equal(shots.filter(x=>x.state==='NEW').length,1);
  assert.equal(shots.filter(x=>x.state==='HELD').length,7);
  assert.equal(shots[0].recipe.sceneType,'hero');
  assert.equal(new Set(shots.map(x=>x.id)).size,8);
  assert.equal(planCorrectionShots('normal',plan,false).filter(x=>x.state==='NEW').length,8);
});
test('the same product, references and correction reuse a proof across clicks and historical jobs',()=>{
  const scope={productId:'cotton',variantId:null,sourceImageUrls:refs};
  const key=(s:typeof scope,n:string,id:string)=>correctionJobId(s,n,'SAREE_ON_MODEL',spec,'mixed','editorial',false,id);
  const first=key(scope,note,'job-a');
  assert.equal(first,key(scope,'  '+note.toUpperCase()+'  ','job-b'));
  assert.notEqual(first,key(scope,'Different placement','job-a'));
  assert.notEqual(first,key({...scope,sourceImageUrls:['another.jpg']},note,'job-a'));
  assert.notEqual(first,key({...scope,productId:'tissue'},note,'job-a'));
});
test('a missing or failed correction check prevents recommendation and archived images stay out',()=>{
  const candidate=[{id:'p',url:'p.jpg',label:'Proof',sceneType:'hero'}];
  for (const correctionMatch of [undefined,false,true]) {
    const review=parseReview({cover:1,images:[{number:1,framing:'whole',sourceMatch:true,sameProduct:true,
      verdict:'recommend',correctionMatch}]},candidate,true);
    assert.equal(review.cover,correctionMatch?'p':null);
    assert.deepEqual(recommendedPhotoIds(review,[{id:'p',decision:'ARCHIVED'}]),[]);
  }
});

test('a guided saree proof edits the photographed arrangement and labels the real attachment order',()=>{
  const photos=['body','pallu','border','blouse','drape'].map(role=>'/api/admin/raw-photos/products/new/123-neejee-shot-saree-'+role+'.jpg');
  const notes=photos.map((url,i)=>({url,label:'Other detail',note:['Plain body edge','Terminal stripes','Tassels beside plain cloth','Separate blouse','Laid out'][i]}));
  const views=buildGallery({...spec,features:notes},'SAREE_ON_MODEL',photos,8);
  assert.equal(views[0].refs[0],photos[4]);
  assert.equal(views[0].label,'Fabric placement proof');
  assert.doesNotMatch(views[0].composition,/standing pose|style the adult model/i);
  for (const shot of views) {
    assert.equal(shot.refs.length,5);
    for (const [i,url] of shot.refs.entries()) {
      const role=photos.indexOf(url);
      assert.ok(shot.composition.includes('Reference '+(i+1)+' is the guided Saree · '+['Open body','Open pallu','Body edge detail','Blouse piece','Drape or fabric layout'][role]));
      assert.ok(shot.composition.includes(notes[role].note));
    }
  }
  const fresh=buildGallery({...spec,correction:undefined,features:notes},'SAREE_ON_MODEL',photos,8);
  assert.equal(fresh[0].label,'Full drape');
});
