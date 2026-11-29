import type { PitariReply } from './pitari';
import { socialStarter, type SakhiLanguage } from './sakhi-language';

type History = ReadonlyArray<{question?:unknown; answer?:unknown}>;
const wedding=/\b(?:wedding|shaadi|shadi|reception|sangeet|nikah)\b|शादी|संगीत|বিয়ে|திருமண|పెళ్లి/i;
const style=/\b(?:wear|wearing|dress up|outfit|attire|makeup|hair|hairstyle|neckline|accessories|look like|diva|pick|style|styling|glam|glamorous|leh[ea]nga|saree|sari|sherwani|anarkali|jumpsuit|sundar|pehnu?n?|pehen\w*|pahenu?n?|dikhna)\b|क्या पहन|साड़ी|পোশাক|உடை|దుస్తు/i;
const store=/\b(?:order|orders|parcel|track|refund|return|exchange|deliver\w*|ship\w*|payment|cod|stock|available|availability|founder|contact|catalogue|catalog|product|price|cost|link|buy|shop|show me|dikhao|aaina|checkout|nee-[\w-]+)\b|ऑर्डर|कीमत|डिलीवरी|ஆர்டர்|অর্ডার|ఆర్డర్/i;
const otherTopic=/\b(?:office meeting|bad day|mood off|just listen|listen to me|gossip|gupshup|unrelated|change the subject|another question)\b/i;
const bolder=/\b(?:diva|glam(?:orous)?|showstopper|stand out|heads? to turn|sabse sundar|dramatic|bold)\b/i;
const specific=/[₹\d]|\b(?:no|not|never|avoid|hate|already|instead|only|except|prefer|must|without|covered|modest|budget|hair|makeup|sleeves|dupatta|necklace|earrings|heels|nahi|nahin|mat|pasand|wheelchair|allerg\w*|pregnan\w*|outdoor|beach|black|blue|green|red|yellow|pink|white|ivory|emerald|wine|maroon|purple|lavender|silver|gold|silk|cotton|satin|organza|blouse|jhumk\w*|jewell?ery|shoes|leh[ea]nga|saree|sari|suit|anarkali|jumpsuit|sherwani|gown|jacket|bride|groom|dulhan|dulha)\b/i;
const shortFollowup=/^(?:yes|haan|nahi|no|night|raat|din|evening|daytime|both|for me|tell me more|aur batao)(?:\b|$)/i;

export function stylingConsultation(message:string,history:History,language:SakhiLanguage,productContext=false):{reply:PitariReply;instant:boolean}|undefined {
  if (productContext || store.test(message) || otherTopic.test(message)) return;
  const prior:string[]=[];
  for (const t of history.slice(-5).reverse()) {
    if (typeof t?.question!=='string' || store.test(t.question) || otherTopic.test(t.question)) break;
    prior.unshift(t.question);
  }
  const context=[...prior,message].join(' ');
  const ongoing=prior.some(q=>style.test(q));
  if (!style.test(message) && !(ongoing && (shortFollowup.test(message) || wedding.test(message) || specific.test(message)))) return;
  if (!wedding.test(context) && !bolder.test(context)) return;
  const hinglish=language==='Hinglish';
  const english=language==='English';
  const detailed=specific.test(context) || /(?:don.?t|doesn.?t) (?:want|wear|like)|ke bina|ke alawa|rather than/i.test(context);
  const night=/\b(?:night|evening|raat|shaam)\b/i.test(context);
  const day=/\b(?:daytime|day wedding|morning|din|subah)\b/i.test(context);
  const bold=bolder.test(message);
  const crush=/\bcrush\b/i.test(message);
  const cousins=/\bcousins?\b/i.test(message);
  const hour=night ? 'night' : day ? 'day' : undefined;

  const garment=message.trim().toLowerCase().replace(/[?!.]+$/,'').trim();
  const saree=/^(?:saree|sari|saree kaise style karun|help me style a saree|let.s (?:do|go with) (?:a |the )?saree)$/.test(garment);
  const lehenga=/^(?:leh[ea]nga|leh[ea]nga wali entry|let.s (?:do|go with) (?:a |the )?lehenga)$/.test(garment);
  if ((saree || lehenga) && ongoing && wedding.test(context) && !specific.test(prior.join(' ')) && (english || hinglish)) {
    const text=saree
      ? hinglish?'Saree wali entry pakki! Pallu ki patli pleats ek kandhe par pin karo, baal low bun mein aur lambe jhumke. Shaadi mein dance bhi kar paoge aur baar-baar pallu sambhaalna bhi nahi padega. Tumhari saree plain hai ya border heavy hai?':'Let’s do the saree. Pin narrow pallu pleats over one shoulder, try long earrings and sweep your hair into a low bun. You can dance without holding the drape all evening. Is your saree plain or does it have a heavy border?'
      : hinglish?'Lehenga it is! Dupatta ek shoulder par pin karo aur doosra end kalai pe halka sa tuck kar lo. Twirl bhi milega aur haath bhi free. Blouse pe kaam heavy hai ya simple?':'Lehenga it is! Pin the dupatta on one shoulder and loop the other end loosely at the wrist for a twirl. Is the blouse heavily embroidered or plain?';
    return {reply:{text,links:[]},instant:!history.some(t=>t?.answer===text)};
  }

  // Detailed preferences and corrections go to the conversational stylist. Do not guess around constraints.
  if (detailed || (!english && !hinglish)) {
    const text=hinglish?'Apni pasand saath rakhte hain. Ek hi detail highlight karo, jaise earrings ya drape. Sabse pehle kya decide karna hai?'
      :english?'Let’s build around what you like wearing. Pick one detail to emphasise, such as the drape or earrings. Which part would you like to settle first?':socialStarter('advice',language);
    return {reply:{text,links:[]},instant:false};
  }
  let text:string;
  if (bold) {
    const opening=crush && cousins ? (hinglish?'Achhaaa, ab samjhi. Cousins ke saath photos bhi, aur crush se nazrein bhi milani hain!':'Ah, I see the assignment. Cousin photos and a certain someone catching your eye!')
      :crush ? (hinglish?'Achha, toh ek khaas nazar ke liye bhi taiyaari hai!':'Ah, there’s someone you’d like to catch the eye of!')
      :hinglish?'Diva mood? Chalo, ek look pakadte hain.':'For a little drama, I’d pick one look and commit to it.';
    const look=hour==='day' ? (hinglish?'Rani-pink saree, sleek pleats aur bade gold jhumke. Neckline khaali rakho, taaki nazar tumhare chehre pe aaye.':'Try a rani-pink saree, sharp pleats and bold gold jhumkas. Leave the neckline bare so the earrings frame your face.')
      :hinglish?'Meri pick deep-wine saree, ek shoulder pe saaf pleats, aur lambe gold earrings. Necklace rehne do; pallu aur earrings ko hi chamakne do.':'My pick is a deep-wine saree, crisp pleats over one shoulder and long gold earrings. Leave the necklace off and let the drape do the work.';
    const next=hinglish?'Saree tumhari vibe hai, ya lehenga wali entry karein?':'Would you feel more yourself in that saree, or shall we give a lehenga the same drama?';
    text=[opening,look,next].join(' ');
  } else if (hour) {
    text=hour==='night' ? (hinglish?'Shaam ke liye emerald achha rahega. Draped saree ke saath antique-gold earrings, ya emerald kurta aur ek textured jacket. Kaunsa silhouette tumhe zyada pasand hai?':'For an evening wedding, try emerald with antique gold. I’d go with a draped saree and earrings, or a kurta and textured jacket. Which silhouette feels more like you?')
      :(hinglish?'Din ki shaadi mein coral rang photos mein khilke aata hai. Chanderi saree aur chhote jhumke, ya coral kurta aur ivory trousers. Kis look mein zyada comfort lagega?':'For a daytime wedding, coral looks lovely in natural light. Try a Chanderi saree with small jhumkas, or a coral kurta with ivory trousers. Which feels more comfortable?');
  } else {
    text=hinglish?'Shaadi hai toh pehle function ka mood pakadte hain. Din mein coral Chanderi aur chhote jhumke khoob khilenge. Shaam ho toh emerald aur antique gold mein thoda drama aa jayega. Function din ka hai ya raat ka?':'For a daytime wedding, I’d start with coral Chanderi and small jhumkas. For an evening one, emerald with antique gold gives you a little more drama. Is the function during the day or at night?';
  }
  return {reply:{text,links:[]},instant:wedding.test(context) && (bold || !ongoing || Boolean(hour)) && !history.some(t=>t?.answer===text)};
}
