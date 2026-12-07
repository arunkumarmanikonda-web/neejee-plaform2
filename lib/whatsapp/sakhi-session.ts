import {createHash} from 'node:crypto';
import {Prisma} from '@prisma/client';
import {prisma} from '@/lib/prisma';
import {respondToSakhi} from '@/lib/sakhi-reply';
import {publicQuestion} from '@/lib/sakhi-conversation';
import type {PitariReply} from '@/lib/pitari';
import {neejeeProject,sessionWindow,whatsappText,type IncomingQuestion} from './sakhi-message';
import {whatsappOrder} from './sakhi-orders';

const templateName='sakhi_whatsapp_reply';
const enabled=()=>process.env.AISENSY_SAKHI_REPLIES==='live';
type Turn={question?:string;answer?:string;piece?:string;order?:string};

export async function queueSakhi(question:IncomingQuestion) {
  if (!enabled()) return false;
  if (!process.env.AISENSY_PROJECT_API_PASSWORD?.trim()) throw Error('Sakhi reply access is unavailable');
  const {id,phone,...payload}=question;
  await prisma.notificationDispatch.createMany({skipDuplicates:true,data:[{
    id,templateName,channel:'WHATSAPP',event:'SAKHI_REPLY',recipient:phone,status:'pending',attempt:0,maxAttempts:3,payloadJson:payload,
  }]});
  return true;
}

export async function deliverSakhi(id:string) {
  if (!enabled()) return;
  const password=process.env.AISENSY_PROJECT_API_PASSWORD?.trim();
  if (!password) return;
  const row=await prisma.notificationDispatch.findFirst({where:{id,templateName,status:'pending',OR:[{nextRetryAt:null},{nextRetryAt:{lte:new Date()}}]}});
  if (!row) return;
  const phone=row.recipient, input=row.payloadJson as Omit<IncomingQuestion,'id'|'phone'>;
  const expires=input.receivedAt+sessionWindow;
  const claim=await prisma.notificationDispatch.updateMany({where:{id,status:'pending',attempt:row.attempt},
    data:{status:'preparing',attempt:{increment:1}}});
  if (!claim.count) return;
  const finish=(from:string,data:Prisma.NotificationDispatchUpdateManyMutationInput)=>
    prisma.notificationDispatch.updateMany({where:{id,status:from,attempt:row.attempt+1},data});
  if (Date.now()>=expires) {await finish('preparing',{status:'expired',payloadJson:Prisma.DbNull});return;}
  let text:string, context:Turn;
  try {
    const rows=await prisma.notificationDispatch.findMany({where:{templateName,recipient:phone,status:{in:['sent','delivered','read']},
      createdAt:{gte:new Date(Date.now()-sessionWindow),lte:row.createdAt}},orderBy:[{createdAt:'desc'},{id:'desc'}],take:5,select:{payloadJson:true}});
    const turns=rows.reverse().map(r=>r.payloadJson as Turn).filter(Boolean);
    const last=turns.at(-1);
    // Give the shared conversation limits a shopper-specific bucket without forwarding a phone or webhook headers.
    const bucket=createHash('sha256').update(phone).digest('hex');
    const request=new Request('https://neejee.com/api/pitari',{headers:{'x-real-ip':bucket}});
    let privateQuestion=false;
    const response=input.question.length<=320 ? await respondToSakhi(request,{
      message:input.question,history:turns.filter(t=>t.question&&!t.order),piece:last?.piece,order:last?.order,
    },{name:input.name,lookupOrder:(intent,language)=>{privateQuestion=true; return whatsappOrder(phone,intent,language,input.name);}}) : null;
    const answer:PitariReply=response ? await response.json() : {text:'Could you send that in a shorter message? I can take one question at a time.',links:[]};
    text=whatsappText(answer);
    context=privateQuestion ? {...(answer.order?{order:answer.order}:{})} : {
      question:publicQuestion(input.question),answer:publicQuestion(answer.text),...(answer.piece?{piece:answer.piece}:{})};
  } catch {
    await finish('preparing',{status:row.attempt+1<3?'pending':'failed',errorMessage:'Sakhi could not prepare the reply.'});
    return;
  }
  if (Date.now()>=expires) {await finish('preparing',{status:'expired',payloadJson:Prisma.DbNull});return;}
  if (!(await finish('preparing',{status:'sending'})).count) return;
  let accepted:string|undefined;
  try {
    const result=await fetch('https://apis.aisensy.com/project-apis/v1/project/'+neejeeProject+'/messages',{
      method:'POST',redirect:'error',headers:{'Content-Type':'application/json','X-AiSensy-Project-API-Pwd':password},
      body:JSON.stringify({to:phone.slice(1),type:'text',recipient_type:'individual',text:{body:text}}),signal:AbortSignal.timeout(10_000),
    });
    if (result.status===429) {
      await finish('sending',{status:row.attempt+1<3?'pending':'failed',nextRetryAt:new Date(Date.now()+60_000),errorMessage:'AiSensy rate limit'});
      return;
    }
    const resultBody=await result.json().catch(()=>null);
    if (result.ok && typeof resultBody?.messages?.[0]?.id==='string') accepted=resultBody.messages[0].id;
  } catch { /* An interrupted submission may already have reached WhatsApp. */ }
  await finish('sending',accepted?{status:'sent',sentAt:new Date(),providerRequestId:accepted,payloadJson:context,errorMessage:null}:
    {status:'review',errorMessage:'AiSensy acceptance could not be confirmed.',payloadJson:Prisma.DbNull});
}

export async function processSakhiQueue() {
  if (!enabled()) return;
  const stale=new Date(Date.now()-180_000);
  await prisma.notificationDispatch.updateMany({where:{templateName,status:'preparing',updatedAt:{lt:stale},attempt:{lt:3}},data:{status:'pending'}});
  await prisma.notificationDispatch.updateMany({where:{templateName,status:'preparing',updatedAt:{lt:stale},attempt:{gte:3}},data:{status:'failed',errorMessage:'Sakhi could not prepare the reply.'}});
  await prisma.notificationDispatch.updateMany({where:{templateName,status:'sending',updatedAt:{lt:stale}},data:{status:'review',payloadJson:Prisma.DbNull,errorMessage:'Check provider acceptance before resending.'}});
  await prisma.notificationDispatch.deleteMany({where:{templateName,createdAt:{lt:new Date(Date.now()-sessionWindow-180_000)}}});
  const due=await prisma.notificationDispatch.findMany({where:{templateName,status:'pending',OR:[{nextRetryAt:null},{nextRetryAt:{lte:new Date()}}]},
    orderBy:{createdAt:'asc'},take:5,select:{id:true}});
  for (const row of due) await deliverSakhi(row.id);
}
