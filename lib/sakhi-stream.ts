import type { PitariReply } from './pitari';

export const sakhiStreamType='application/x-ndjson';

// UTF-8 letters and JSON lines can both be split across network chunks.
export async function* responseLines(body:ReadableStream<Uint8Array>) {
  const reader=body.getReader(), decoder=new TextDecoder();
  let buffer='';
  try {
    while (true) {
      const {done,value}=await reader.read();
      buffer+=done ? decoder.decode() : decoder.decode(value,{stream:true});
      const lines=buffer.split('\n');
      buffer=lines.pop() || '';
      for (const line of lines) yield line.trimEnd();
      if (done) break;
    }
    if (buffer) yield buffer.trimEnd();
  } finally {
    await reader.cancel().catch(()=>{});
    reader.releaseLock();
  }
}

export async function readSakhiAnswer(response:Response, showDraft:(draft:string)=>void):Promise<PitariReply> {
  if (!response.body || !response.headers.get('content-type')?.includes(sakhiStreamType)) return response.json();
  let draft='';
  for await (const line of responseLines(response.body)) {
    if (!line) continue;
    const event=JSON.parse(line);
    if (event.answer) return event.answer;
    if (typeof event.delta==='string') {draft+=event.delta;showDraft(draft);}
  }
  throw Error('Reply interrupted');
}
