import assert from 'node:assert/strict';
import test from 'node:test';
import Module from 'node:module';
import { uploadCataloguePhoto } from '../../lib/admin/upload-catalogue-photo';

test('a full-size catalogue photo crosses the upload boundary intact before a public URL is returned',async t => {
  const prototype=Module.prototype as unknown as {require:(id:string)=>any};
  const original=prototype.require;
  const bytes=new Uint8Array(5*1024*1024);
  bytes.set([255,216,255,224,0,16]);
  const name='lamp.jpg',folder='products/lamp';
  const path=folder+'/123456-abc-'+name;
  let temporary:File|undefined;
  let published:Buffer|undefined;
  let cleaned=false;
  let editor=true;
  const prefix='catalogue-intake/editor/';
  const storage={
    PRIVATE_AI_STORAGE_BUCKET:'private',
    makeUploadPath:()=>path,
    createSignedUploadUrl:async (key:string,bucket:string)=>{
      assert.equal(key,prefix+path);assert.equal(bucket,'private');
      return {signedUrl:'https://storage.example.test/transfer'};
    },
    fetchPrivateAiObject:async (key:string)=>{
      assert.equal(key,prefix+path);
      return new Response(temporary);
    },
    uploadFile:async (key:string,contents:Buffer)=>{
      assert.equal(key,path);published=contents;
      return {url:'https://catalogue.example.test/'+path,path};
    },
    deleteFile:async (key:string)=>{assert.equal(key,'private-ai:'+prefix+path);cleaned=true;},
  };
  t.mock.method(prototype,'require',function(this:Module,id:string){
    if(id==='@/lib/auth')return {getSession:async()=>({id:'editor'}),requireRole:()=>editor};
    if(id==='@/lib/storage')return storage;
    return original.call(this,id);
  });
  const {POST}=require('../../app/api/admin/upload/staged/route');
  const origin='https://shop.example.test';
  const call=(payload:object)=>POST(new Request(origin+'/api/admin/upload/staged',{method:'POST',headers:{origin,'Content-Type':'application/json'},body:JSON.stringify(payload)}));
  t.mock.method(globalThis,'fetch',async (url:string,init:RequestInit)=>{
    if(url==='/api/admin/upload/staged')return call(JSON.parse(String(init.body)));
    assert.equal(url,'https://storage.example.test/transfer');
    assert.equal(init.method,'PUT');temporary=init.body as File;
    return new Response(null,{status:200});
  });
  const makeFile=()=>new File([bytes],name,{type:'image/jpeg'});
  assert.equal(await uploadCataloguePhoto(makeFile(),folder),'https://catalogue.example.test/'+path);
  assert.deepEqual(published,Buffer.from(bytes));assert.ok(cleaned);
  published=undefined;cleaned=false;bytes[0]=0;temporary=makeFile();
  const args={action:'complete',size:bytes.length,type:'image/jpeg',path};
  assert.equal((await call(args)).status,400);assert.equal(published,undefined);assert.ok(cleaned);
  editor=false;
  assert.equal((await call(args)).status,401);
});
