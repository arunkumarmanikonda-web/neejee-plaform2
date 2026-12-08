import {test} from 'node:test';
import assert from 'node:assert/strict';
import Module from 'node:module';

const leaf={id:'lamps',slug:'table-lamps',name:'Table lamps',path:'home/lighting/table-lamps'};
const result={categorySlug:leaf.slug,name:'Blue ceramic table lamp',description:'A glazed blue ceramic lamp with an ivory shade.',
  poeticLine:'An ivory shade above a blue glazed base.',pieceFacts:{colour:'blue'},variants:[]};

test('photos and notes create a reviewable draft with no commercial or publishing input from the model',async t=>{
  const photo='https://store.example/products/new/lamp.jpg';
  let offline = false;
  const state:{item:any; options:any[]; pages:any[]; jobs:any[]; banner:any; modelCalls:number}=
    {item:null,options:[],pages:[],jobs:[],banner:null,modelCalls:0};
  const tx={
    product:{create:async({data}:any)=>(state.item=data)},
    category:{findUnique:async()=>leaf},
    variant:{createMany:async({data}:any)=>{state.options=data;}},
    cmsPage:{create:async({data}:any)=>{state.pages.push(data);}},
    aiPhotoJob:{create:async({data}:any)=>{state.jobs.push(data);}},
    banner:{create:async({data}:any)=>{state.banner=data;}},
  };
  const db={...tx, product:{findUnique:async({where}:any)=>where.id===state.item?.id && where.id ? state.item:null,
    findFirst:async()=>null},category:{findUnique:async()=>leaf,findMany:async()=>[leaf]},$transaction:async(fn:Function)=>fn(tx)};
  const prototype=Module.prototype as unknown as {require:(id:string)=>any};
  const original=prototype.require;
  const mocks:Record<string,unknown>={
    '@/lib/prisma':{prisma:db},'@/lib/auth':{getSession:async()=>({role:'ADMIN',id:'staff'}),requireRole:()=>true},
    '@/lib/catalog/draft-photo-input':{draftPhotoInputs:async(urls:string[])=>urls.map(()=>'data:image/jpeg;base64,dGVzdA==')},
    '@/lib/storage':{storagePathFromPublicUrl:(url:string)=>url===photo ? 'products/new/lamp.jpg':null},
    '@/lib/ai':{openaiChat:async({messages}:any)=>{
      state.modelCalls++;
      if (offline) return {ok:false,errorCode:'timeout'};
      assert.equal(messages[0].content[1].image_url.url,'data:image/jpeg;base64,dGVzdA==');
      assert.match(messages[0].content[0].text,/blue ceramic lamp/i);
      return {ok:true,json:{...result,mrp:100,sellingPrice:18,inventory:12,sku:'MODEL-SKU',status:'ACTIVE',
        catalogueImageApproved:true,variants:[{size:null,color:'Blue',inventory:15},{size:null,color:'Blue'},{size:'XL',color:'Red'}]}};
    }},
  };
  t.mock.method(prototype,'require',function(this:Module,id:string){return Object.hasOwn(mocks,id)?mocks[id]:original.call(this,id);});
  const {POST}=require('../../app/api/admin/products/route');
  const data={mode:'raw-intake',creationKey:'483665a9-1c24-4aa6-a94c-078e8151b471',notes:'Blue ceramic lamp. Available in Blue.',
    images:[photo],includeBanner:true,sku:'INJECTED',status:'ACTIVE',sellingPrice:123,mrp:123};
  const submit=(input:any)=>POST(new Request('https://shop.example/api/admin/products',{method:'POST',body:JSON.stringify(input)}));
  assert.equal((await submit({...data,images:['https://other.example/x.jpg']})).status,400);
  const response=await submit(data);
  assert.equal(response.status,200,JSON.stringify(await response.clone().json()));
  assert.equal(state.item.status,'DRAFT');assert.equal(state.item.mrp,0);assert.equal(state.item.sellingPrice,0);
  assert.match(state.item.sku,/^NEE-TAB-/);assert.deepEqual(state.item.images,[]);assert.deepEqual(state.pages[0].sections.originals,[photo]);assert.deepEqual(state.options[0].images,[]);
  assert.equal(state.item.catalogueImageApproved,false);assert.equal(state.item.seoTitle,result.name);
  assert.equal(state.item.catalogueStoryBlock,result.poeticLine);assert.equal(state.options.length,1);
  assert.equal(state.options[0].sku,state.item.sku+'-V01');assert.equal(state.options[0].inventory,0);
  assert.equal(state.banner.active,false);assert.equal(state.jobs.length,2);
  assert.ok(state.pages.some(p=>p.status==='DRAFT' && p.sections.notes===data.notes));
  assert.equal((await submit(data)).status,200);assert.equal(state.modelCalls,1);assert.equal(state.jobs.length,2);

  const { restoredDraftId }=require('../../lib/catalog/creation-intake');
  state.item.id=restoredDraftId(data.images,data.notes);
  assert.equal((await (await submit({...data,includeBanner:false})).json()).product.id,state.item.id);
  assert.equal(state.modelCalls,1);

  offline=true;
  const {draftFromOriginals}=require('../../lib/catalog/raw-product-draft');
  const chanderi={id:'chanderi',name:'Chanderi',slug:'women-sarees-chanderi',path:'Women/Sarees/Chanderi'};
  const notes='Linens tissue silk saree from chanderi. Supplier cost 100.';
  const fallback=await draftFromOriginals(notes,[photo],[leaf,chanderi]);
  assert.equal(fallback.copySource,'notes');
  assert.equal(fallback.category.id,'chanderi');
  assert.deepEqual(fallback.studioReferences,[photo]);
  assert.doesNotMatch(JSON.stringify(fallback.copy),/supplier|100/i);
  await assert.rejects(draftFromOriginals(notes,[photo],[chanderi],{allowNotesDraft:false}),/photos are saved/);
  await assert.rejects(draftFromOriginals('Supplier cost 100',[photo],[leaf,chanderi]),/Choose a catalogue category/);
});

test('each category uses the same draft contract and only recorded variation options survive',async()=>{
  const {readRawDraft}=await import('../../lib/catalog/raw-product-draft');
  for(const slug of ['sarees','kurta-sets','jewellery','floor-lamps','pottery','perfumes']){
    const category={...leaf,slug};
    const output=readRawDraft({...result,categorySlug:slug,variants:[{size:'M',color:'Indigo'},{size:'XL',color:'Indigo'}]},[category],'Indigo, size M.');
    assert.equal(output.category.slug,slug);assert.deepEqual(output.variants,[{size:'M',color:'Indigo',images:[]}]);
    assert.ok(output.copy.seoDesc.length<=160);
  }
  const shades=readRawDraft({...result,variants:[{color:'Blue',photoNumbers:[1,3]},{color:'Yellow',photoNumbers:[2,12]}]},
    [leaf],'Available in Blue and Yellow.',['front','yellow','back']);
  assert.deepEqual(shades.studioReferences,['front','back']);assert.deepEqual(shades.variants[1].images,['yellow']);
  assert.deepEqual(readRawDraft({...result,variants:[{size:'M'}]},[leaf],'Maroon lamp').variants,[]);
  assert.throws(()=>readRawDraft({...result,categorySlug:'invented'},[leaf],''),/category/);
  assert.throws(()=>readRawDraft({...result,description:''},[leaf],''),/incomplete listing/);
});

test('a banner job renders wide artwork into its inactive banner without changing the product gallery',async t=>{
  const {bannerJobId,draftBannerId}=await import('../../lib/catalog/creation-intake');
  const id='njp_banner', jobId=bannerJobId(id), url='https://store.example/creatives/wide.jpg';
  let banner:any, variant:any, state='QUEUED';
  const jobs={updateMany:async()=>({count:1}),update:async({data}:any)=>{state=data.status;},findUnique:async()=>({
    id:jobId,productId:id,sourceImageUrls:['original'],product:{name:'Ceramic lamp'},strategy:'LAMP_ON_CONSOLE',variantCount:1,
  })};
  const tx={aiPhotoJob:jobs,aiPhotoVariant:{createMany:async({data}:any)=>{variant=data[0];}},banner:{updateMany:async(args:any)=>{banner=args;}}};
  const mocks:Record<string,unknown>={'@/lib/prisma':{prisma:{cmsPage:{findUnique:async()=>null},aiPhotoJob:jobs,$transaction:async(fn:Function)=>fn(tx)}},
    '@/lib/ai/creative-images':{runCreativeImages:async(req:any)=>{
      assert.equal(req.aspect,'16:9');assert.deepEqual(req.input.image_urls,['original']);assert.match(req.input.prompt,/negative space/i);
      return {ok:true,stored:true,data:{images:[{url}]}};
    }}};
  const prototype=Module.prototype as unknown as {require:(id:string)=>any};const original=prototype.require;
  t.mock.method(prototype,'require',function(this:Module,key:string){return Object.hasOwn(mocks,key)?mocks[key]:original.call(this,key);});
  const {runAiPhotoJob}=require('../../lib/ai-photo-studio/generate');
  assert.equal((await runAiPhotoJob(jobId)).ok,true);
  assert.equal(state,'COMPLETED');assert.equal(variant.decision,'PENDING');
  assert.deepEqual(banner,{where:{id:draftBannerId(id),active:false,image:null},data:{image:url}});
});

test('saree drafts keep visible design, finish SEO cleanly and withhold undocumented processes and care', async () => {
  const {readRawDraft}=await import('../../lib/catalog/raw-product-draft');
  const category={id:'c',slug:'women-sarees-chanderi',name:'Chanderi',path:'Women/Sarees/Chanderi'};
  const name='Golden Yellow Tissue Silk Chanderi Saree with Deep Pink Border';
  const input={name,categorySlug:category.slug,poeticLine:'Deep pink stripes on gold.',
    description:'A golden body with a pink border. Handwoven by skilled artisans.',
    seoTitle:name+' - Traditional Handcrafted Collection',seoDesc:'A golden body with a deep pink striped border. '+'The border shows a repeating geometric motif with pink stripes. '.repeat(5),
    careInstructions:'Dry clean only.',sustainabilityNote:'Minimal chemical processing.',craft:'Handloom weaving',material:'Tissue silk',
    catalogueStoryBlock:'Handwoven by local artisans.',pieceFacts:{border:'deep pink',weave:'Handloom weaving',cloth:'Tissue silk'}};
  const {copy,pieceFacts}=readRawDraft(input,[category],'Linens tissue silk saree from chanderi');
  assert.equal(copy.description,'A golden body with a pink border.');
  assert.equal(copy.seoTitle,name);
  assert.ok(copy.seoDesc.length<=160 && /[.!?…]$/.test(copy.seoDesc));
  assert.match(copy.careInstructions,/care label/);assert.doesNotMatch(copy.careInstructions,/dry clean/i);
  assert.match(copy.sustainabilityNote,/extend the life/);assert.doesNotMatch(copy.sustainabilityNote,/chemical|organic|certified/i);
  assert.equal(copy.craft,'Chanderi');assert.equal(copy.state,'Madhya Pradesh');assert.equal(copy.cluster,'');
  assert.equal(copy.material,'Tissue silk');assert.equal(copy.catalogueStoryBlock,'Deep pink stripes on gold.');
  assert.equal(pieceFacts.weave,undefined);assert.equal(pieceFacts.border,'deep pink');
  assert.equal(pieceFacts.cloth,undefined);
  assert.match(copy.story,/In Chanderi, Madhya Pradesh/);
  assert.match(copy.story,/metallic threads/);
  assert.doesNotMatch(copy.story,/pink stripes/i);
  const documented=readRawDraft(input,[category],'Handloom weaving. Dry clean only.');
  assert.equal(documented.copy.careInstructions,'Dry clean only.');
  assert.equal(documented.copy.craft,'Handloom weaving');
  const measured=readRawDraft({...input,description:'The stripe is 1.5 cm wide.',seoTitle:name+' in warm golden yellow and deep pink'},[category],'Stripe width 1.5 cm.');
  assert.equal(measured.copy.description,'The stripe is 1.5 cm wide.');
  assert.equal(measured.copy.seoTitle,name);
});

test('turns studio observations into shopper copy across a raw product draft', async () => {
  const { readRawDraft }=await import('../../lib/catalog/raw-product-draft');
  const category={id:'s',name:'Sarees',slug:'sarees',path:'Women/Sarees'};
  const draft=readRawDraft({categorySlug:category.slug,name:'Copper-gold saree',poeticLine:'Deep pink border.',
    description:'Narrow stripes lead into a deep pink border with repeating motifs, shown close up in the original photographs.',
    seoDesc:'The uploaded images show a copper-gold body with a deep pink border.',
    pieceFacts:{colour:'Deep copper-gold',border:'As seen in the source photographs, the border has narrow stripes.'}
  },[category],'Deep copper-gold saree with deep pink border.');
  assert.equal(draft.copy.description,'Narrow stripes lead into a deep pink border with repeating motifs.');
  assert.equal(draft.copy.seoDesc,'A copper-gold body with a deep pink border.');
  assert.equal(draft.pieceFacts.border,'The border has narrow stripes.');
});
