import {Prisma} from '@prisma/client';
import {prisma} from '@/lib/prisma';
import {answerOrder,orderQuestion} from '@/lib/sakhi-orders';
import type {SakhiLanguage} from '@/lib/sakhi-language';
import type {PitariReply} from '@/lib/pitari';
import {checkoutPhoneForms,orderUpdateText} from './sakhi-message';

type Intent=NonNullable<ReturnType<typeof orderQuestion>>;

export async function whatsappOrder(phone:string,intent:Intent,language:SakhiLanguage,name?:string):Promise<PitariReply> {
  // This receipt freezes the contact entered at checkout, including guest and opted-out purchases.
  const matches=await prisma.$queryRaw<{id:string}[]>`
    SELECT o.id FROM "Order" o
    WHERE EXISTS (SELECT 1 FROM "NotificationDispatch" d
      WHERE d."orderId"=o.id AND d.channel='WHATSAPP' AND d."templateName"='checkout_receipt'
        AND regexp_replace(d.recipient, '[^+0-9]', '', 'g') IN (${Prisma.join(checkoutPhoneForms(phone))}))
      ${intent.number ? Prisma.sql`AND o."orderNumber"=${intent.number}` : Prisma.empty}
    ORDER BY o."createdAt" DESC, o.id DESC LIMIT 3`;
  if (!matches.length) {
    const missing: Record<SakhiLanguage,string>={
      English:'I couldn’t match an order to this WhatsApp number. If you used another number at checkout, your order number and checkout email will work on the tracking page.',
      Hinglish:'Is WhatsApp number par matching order nahi mila. Doosre number se checkout kiya tha? Order number aur checkout email se neeche track kijiye.',
      Hindi:'इस WhatsApp नंबर से कोई ऑर्डर नहीं मिला। नीचे अपना ऑर्डर नंबर और चेकआउट वाला ईमेल डालकर स्थिति देखें।',
      Bengali:'এই WhatsApp নম্বরে অর্ডার খুঁজে পেলাম না। নিচের লিঙ্কে অর্ডার নম্বর ও চেকআউটের ইমেল দিয়ে দেখুন।',
      Tamil:'இந்த WhatsApp எண்ணில் ஆர்டர் கிடைக்கவில்லை. கீழே ஆர்டர் எண்ணையும் வாங்கும்போது அளித்த மின்னஞ்சலையும் பயன்படுத்தவும்.',
      Telugu:'ఈ WhatsApp నంబరుతో ఆర్డర్ కనిపించలేదు. కింది లింకులో ఆర్డర్ నంబరు, చెకౌట్ ఈమెయిల్ నమోదు చేయండి.',
    };
    return {text:missing[language],links:[{label:'Track my order',href:'/help/track'}]};
  }
  const orders=await prisma.order.findMany({where:{id:{in:matches.map(m=>m.id)}},orderBy:[{createdAt:'desc'},{id:'desc'}],
    select:{orderNumber:true,status:true,paymentStatus:true,total:true,createdAt:true,shippedAt:true,deliveredAt:true,courier:true,awbNumber:true,
      items:{select:{quantity:true,product:{select:{name:true}}}},disputes:{where:{resourceType:'ORDER',id:{startsWith:'return-'}},select:{status:true}}}});
  const answer=await answerOrder(phone,intent,async()=>orders,language);
  const text=orders.length && language==='English' && !intent.returns ? orderUpdateText(orders[0],name) : answer.text;
  return {...answer,text,links:orders.map((order,i)=>({label:i===0?'Track my order':order.orderNumber,href:'/help/track?order='+encodeURIComponent(order.orderNumber)}))};
}
