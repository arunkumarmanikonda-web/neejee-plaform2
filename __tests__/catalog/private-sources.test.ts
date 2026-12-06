import test from 'node:test';
import assert from 'node:assert/strict';
import Module from 'node:module';
import {isSourcePhoto,rawPhotoPath,rawPhotoRoute} from '../../lib/catalog/raw-photo-reference';
import {resolveMedia} from '../../lib/catalog/media-read';

test('source photos stay private across upload, cover and variant fallback',async t=>{
  const path='products/new/1234-aa-body.jpg',url=rawPhotoRoute+path;
  const old='https://store.example/storage/v1/object/public/neejee-media/'+path;
  const output='https://store.example/storage/v1/object/public/neejee-media/products/p/creatives/view.jpg';
  assert.equal(rawPhotoPath(url),path); assert.equal(rawPhotoPath(rawPhotoRoute+'../test'),null);
  assert.equal(isSourcePhoto(old),true);assert.equal(isSourcePhoto(output),false);
  const media=resolveMedia({id:'p',slug:'piece',cataloguePreferredImage:old,images:[url],variants:[{id:'v',images:[old,output]}]});
  assert.equal(media.primaryImage,output);assert.deepEqual(media.gallery,[output]);
  const prototype=Module.prototype as unknown as {require:(id:string)=>any};
  const original=prototype.require;
  const data=Buffer.from('private JPEG');
  let staff=false;let reads=0;let saved=false;
  t.mock.method(prototype,'require',function(this:Module,id:string){
    if(id==='@/lib/auth')return {getSession:async()=>staff?{role:'ADMIN'}:null,requireRole:()=>staff};
    if(id==='@/lib/storage')return {
      saveCatalogueSource:async(p:string,b:Buffer)=>{assert.equal(p,path);assert.deepEqual(b,data);saved=true;},
      fetchCatalogueUpload:async(p:string)=>{assert.equal(p,'raw/'+path);reads++;return new Response(data,{headers:{'content-type':'image/jpeg'}});},
      uploadFile:()=>{throw Error('Raw data sent to public storage');},
    };
    return original.call(this,id);
  });
  const {saveCataloguePhoto}=require('../../lib/catalog/raw-photo-storage');
  assert.equal((await saveCataloguePhoto(path,data,'image/jpeg')).url,url);assert.equal(saved,true);
  const {GET}=require('../../app/api/admin/raw-photos/[...path]/route');
  const ctx={params:Promise.resolve({path:path.split('/')})};
  assert.equal((await GET(new Request('https://example.test'+url),ctx)).status,401);assert.equal(reads,0);
  staff=true;const image=await GET(new Request('https://example.test'+url),ctx);
  assert.equal(await image.text(),'private JPEG');assert.match(image.headers.get('Cache-Control'),/private, no-store/);
});

test('studio previews can be reviewed privately and only the selected output is copied for publication',async t=>{
  const output='products/p/creatives/intake-p-view-1.jpg',jpeg=Buffer.from([255,216,255,217]);
  const uploaded:string[]=[];
  const prototype=Module.prototype as unknown as {require:(id:string)=>any};
  const original=prototype.require;
  t.mock.method(prototype,'require',function(this:Module,id:string){
    if(id==='@/lib/storage')return {
      saveCatalogueSource:async(path:string)=>{assert.equal(path,output);},
      fetchCatalogueUpload:async(path:string)=>{assert.equal(path,'raw/'+output);return new Response(jpeg);},
      uploadFile:async(path:string,bytes:Buffer)=>{uploaded.push(path);assert.deepEqual(jpeg,bytes);return {url:'https://example.test/'+path};},
    };
    return original.call(this,id);
  });
  const mod=require.resolve('../../lib/catalog/raw-photo-storage');
  delete require.cache[mod];
  const {saveStudioPreview,publishStudioPreview}=require(mod);
  const preview=await saveStudioPreview(output,jpeg);
  assert.equal(preview,rawPhotoRoute+output);
  assert.equal(isSourcePhoto(preview),true);
  assert.deepEqual(uploaded,[]);
  assert.equal(await publishStudioPreview(preview),'https://example.test/'+output);
  assert.deepEqual(uploaded,[output]);
});
