const multipartLimit = 3.5 * 1024 * 1024;

export async function uploadCataloguePhoto(file:File,folder:string,endpoint='/api/admin/upload'):Promise<string> {
  if (endpoint === '/api/admin/upload' && file.size > multipartLimit) {
    const details = {name:file.name,type:file.type,size:file.size,folder};
    const step = async (body:object) => {
      const response = await fetch('/api/admin/upload/staged',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
      const data = await response.json().catch(()=>({}));
      if (!response.ok) throw Error(data.error || 'The photo upload could not be confirmed.');
      return data;
    };
    const {signedUrl,path} = await step({...details,action:'prepare'});
    const sent = await fetch(signedUrl,{method:'PUT',headers:{'Content-Type':file.type},body:file});
    if (!sent.ok) throw Error('The photo transfer failed. Select the photo again.');
    const saved = await step({...details,action:'complete',path});
    if (!saved.files?.[0]?.url) throw Error('The saved photo could not be found.');
    return saved.files[0].url;
  }
  const data = new FormData();
  data.append('folder',folder);
  data.append('file',file);
  const response = await fetch(endpoint,{method:'POST',credentials:'include',body:data});
  const saved = await response.json().catch(()=>({}));
  const url = saved.files?.[0]?.url || saved.url;
  if (!response.ok || typeof url!=='string') throw Error(saved.error || 'The photo upload did not finish.');
  return url;
}
