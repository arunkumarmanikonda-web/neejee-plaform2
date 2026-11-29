import type { PitariReply } from './pitari';
import type { SakhiLanguage } from './sakhi-language';
import { formatINR } from './money';

const tracking = { label: 'Track a guest order', href: '/help/track' };
const orders = { label: 'View my orders', href: '/account?tab=orders' };
const orderPattern = /\bNEE-[A-Z\d-]+\b/i;
const pretty = (value: string) => (value === 'CANCELLED_BUG' ? 'cancelled' : value.toLowerCase().replaceAll('_', ' '));

export function orderQuestion(question: string, prior?: unknown) {
  const explicit = question.match(orderPattern)?.[0].toUpperCase();
  const personal = /(?<![\p{L}\p{N}])(?:my|our|mera|meri|mere|मेरा|मेरे|मेरी)\s+(?:(?:last|latest|recent|previous|most recent)\s+)?(?:orders?|parcels?|packages?|deliver(?:y|ies)|shipment|payment|refund|return|purchase|ऑर्डर|रिफंड)|(?:track|locate|status of) (?:an? |the )?(?:order|parcel)|order (?:status|kaha|kab)|where(?:'s| is) (?:the |my )?(?:order|parcel)|ऑर्डर.*(?:कब|कहाँ)/iu.test(question);
  const regional=/(?:আমার|আমাদের).*(?:অর্ডার|পার্সেল)|(?:என்|என்னுடைய|எனது).*(?:ஆர்டர்|பார்சல்)|(?:నా|మా).*(?:ఆర్డర్|పార్సెల్)|(?:ऑर्डर|ఆర్డర్|অর্ডার|ஆர்டர்).*(?:है|কোথায়|எங்கே|ఎక్కడ)/u.test(question);
  const saved = typeof prior === 'string' && /^NEE-[A-Z\d-]{1,48}$/i.test(prior) ? prior.toUpperCase() : undefined;
  const following = saved && /\b(it|that order|this order|paid|payment|delivered|shipped|courier|refund|tracking|cancel|return|when will it arrive)\b/i.test(question) && !/policy|usually|generally/i.test(question);
  if (!explicit && !personal && !regional && !following) return null;
  return { number: explicit || (/latest|most recent|last order|all (?:my )?orders|my orders/i.test(question) ? undefined : saved), returns: /return|refund|रिफंड/i.test(question) };
}

type Summary = {
  orderNumber: string; status: string; paymentStatus: string; total: number;
  createdAt: Date; shippedAt: Date | null; deliveredAt: Date | null;
  courier: string | null; awbNumber: string | null;
  items: { quantity: number; product: { name: string } }[];
  disputes: { status: string }[];
};
type Lookup = (userId: string, number?: string) => Promise<Summary[]>;
export async function answerOrder(userId: string | undefined, intent: NonNullable<ReturnType<typeof orderQuestion>>, lookup: Lookup, language:SakhiLanguage='English'): Promise<PitariReply> {
  const local=orderCopy[language];
  if (!userId && local) return {text:local.signIn,links:[{label:local.login,href:'/login?next=%2Faccount%3Ftab%3Dorders'},tracking]};
  if (!userId) return { text: 'Sign in and I can check your latest order, payment or return. If you checked out as a guest, use your order number and checkout email in guest tracking.', links: [{label:'Sign in to my account',href:'/login?next=%2Faccount%3Ftab%3Dorders'},tracking] };
  const rows = await lookup(userId, intent.number);
  if (!rows.length && local) return {text:local.missing,links:[orders,tracking]};
  if (!rows.length) return {text:intent.number ? 'I couldn’t find that order in this account. Check the number on your confirmation, or use guest tracking if you checked out as a guest.' : 'I couldn’t find an order in this account yet. If you checked out as a guest, you can still track it.',links:[orders,tracking]};
  const order = rows[0];
  const date = (value: Date) => value.toLocaleDateString('en-IN',{timeZone:'Asia/Kolkata',day:'numeric',month:'short',year:'numeric'});
  const detail = (number: string) => ({label:'View '+number,href:'/orders/'+encodeURIComponent(number)});
  if (local) {
    const lines=[order.orderNumber+' · '+date(order.createdAt),order.items.map(i=>i.quantity+' × '+i.product.name).join(', '),
      local.status+' · '+pretty(order.status),local.payment+' · '+pretty(order.paymentStatus),local.total+' · '+formatINR(order.total)];
    if (order.deliveredAt) lines.push(local.delivered+' · '+date(order.deliveredAt));
    else if (order.shippedAt) lines.push(local.shipped+' · '+date(order.shippedAt));
    if (order.courier || order.awbNumber) lines.push([order.courier,order.awbNumber].filter(Boolean).join(' · '));
    if (intent.returns) lines.push(order.disputes.length ? local.returns+' · '+order.disputes.map(d=>pretty(d.status)).join(', ') : local.noReturn);
    return {text:lines.filter(Boolean).join('\n'),links:rows.map(r=>({label:r.orderNumber,href:'/orders/'+encodeURIComponent(r.orderNumber)})),order:order.orderNumber};
  }
  const lines = [order.orderNumber+' · '+date(order.createdAt),order.items.map(i=>i.quantity+' × '+i.product.name).join(', '),'Order '+pretty(order.status)+'. Payment '+pretty(order.paymentStatus)+'. Total '+formatINR(order.total)+'.'];
  if (order.deliveredAt) lines.push('Delivered on '+date(order.deliveredAt)+'.');
  else if (order.shippedAt) lines.push('Shipped on '+date(order.shippedAt)+'.');
  if (order.courier || order.awbNumber) lines.push([order.courier,order.awbNumber && 'Tracking number '+order.awbNumber].filter(Boolean).join(' · '));
  if (intent.returns) lines.push(order.disputes.length ? 'Return request status: '+order.disputes.map(d=>pretty(d.status)).join(', ')+'.' : 'There is no return request recorded for this order. Open the order to see the options for each item.');
  if (rows.length > 1) lines.push('I’ve shown your most recent order. You can open an earlier one below.');
  return {text:lines.filter(Boolean).join('\n'),links:rows.map(r=>detail(r.orderNumber)),order:order.orderNumber};
}

type OrderCopy={signIn:string;login:string;missing:string;status:string;payment:string;total:string;shipped:string;delivered:string;returns:string;noReturn:string};
const orderCopy: Partial<Record<SakhiLanguage,OrderCopy>> = {
  Hinglish:{signIn:'Sign in kar lijiye, phir main aapka order check kar sakti hoon. Guest checkout kiya tha? Order number aur checkout email se neeche track kijiye.',login:'Sign in karein',missing:'Is account mein matching order nahi mila. Guest checkout kiya tha toh order number aur email se track kijiye.',status:'Order ka status',payment:'Payment',total:'Total',shipped:'Dispatch hua',delivered:'Deliver hua',returns:'Return ka status',noReturn:'Is order par abhi koi return request darj nahi hai.'},
  Hindi:{signIn:'अपना ऑर्डर देखने के लिए साइन इन करें। अतिथि के रूप में खरीदा था तो ऑर्डर नंबर और ईमेल से ट्रैक करें।',login:'साइन इन करें',missing:'इस खाते में वह ऑर्डर नहीं मिला। अतिथि ऑर्डर को नंबर और ईमेल से ट्रैक करें।',status:'ऑर्डर की स्थिति',payment:'भुगतान',total:'कुल',shipped:'भेजा गया',delivered:'पहुँचा',returns:'वापसी की स्थिति',noReturn:'इस ऑर्डर पर वापसी का कोई अनुरोध दर्ज नहीं है।'},
  Bengali:{signIn:'অর্ডার দেখতে সাইন ইন করুন। অতিথি হিসেবে কিনলে অর্ডার নম্বর ও ইমেল দিয়ে ট্র্যাক করুন।',login:'সাইন ইন',missing:'এই অ্যাকাউন্টে অর্ডারটি পাওয়া যায়নি। অতিথি অর্ডার নম্বর ও ইমেল দিয়ে ট্র্যাক করুন।',status:'অর্ডারের অবস্থা',payment:'পেমেন্ট',total:'মোট',shipped:'পাঠানো হয়েছে',delivered:'পৌঁছেছে',returns:'ফেরতের অবস্থা',noReturn:'ফেরতের কোনও অনুরোধ নেই।'},
  Tamil:{signIn:'உங்கள் ஆர்டரைப் பார்க்க உள்நுழையுங்கள். விருந்தினராக வாங்கியிருந்தால் ஆர்டர் எண் மற்றும் மின்னஞ்சலுடன் கண்காணிக்கலாம்.',login:'உள்நுழைய',missing:'இந்தக் கணக்கில் அந்த ஆர்டர் கிடைக்கவில்லை. விருந்தினர் ஆர்டரை எண் மற்றும் மின்னஞ்சலுடன் கண்காணிக்கலாம்.',status:'ஆர்டர் நிலை',payment:'கட்டணம்',total:'மொத்தம்',shipped:'அனுப்பப்பட்டது',delivered:'வழங்கப்பட்டது',returns:'திருப்பி அனுப்பும் நிலை',noReturn:'இந்த ஆர்டருக்கு திருப்பி அனுப்பும் கோரிக்கை இல்லை.'},
  Telugu:{signIn:'మీ ఆర్డర్ చూడటానికి సైన్ ఇన్ చేయండి. అతిథిగా కొనుగోలు చేస్తే ఆర్డర్ నంబర్, ఈమెయిల్‌తో ట్రాక్ చేయండి.',login:'సైన్ ఇన్',missing:'ఈ ఖాతాలో ఆ ఆర్డర్ కనిపించలేదు. అతిథి ఆర్డర్‌ను నంబర్, ఈమెయిల్‌తో ట్రాక్ చేయండి.',status:'ఆర్డర్ స్థితి',payment:'చెల్లింపు',total:'మొత్తం',shipped:'పంపిన తేదీ',delivered:'అందిన తేదీ',returns:'రిటర్న్ స్థితి',noReturn:'ఈ ఆర్డర్‌కు రిటర్న్ అభ్యర్థన లేదు.'},
};
