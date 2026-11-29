import type { PitariReply } from './pitari';
import type { SakhiLanguage } from './sakhi-language';
import { sakhiCompliment, replyToCompliment } from './sakhi-compliments';

type Phrase = 'hello' | 'wellbeing' | 'thanks' | 'style' | 'praise';
const phrases: Record<SakhiLanguage,Record<Phrase,string>> = {
  English:{hello:'Hi{name}! How’s your day going?',wellbeing:'Ready for a little gupshup! How are you doing{name}?',thanks:'You’re welcome{name}!',style:'Which saree are we styling? Tell me its colour and where you’re wearing it.',praise:'You made me smile!'},
  Hinglish:{hello:'Arre, hi{name}! Kaisa chal raha hai aaj ka din?',wellbeing:'Gupshup ke liye bilkul ready! Aap kaise ho{name}?',thanks:'Kabhi bhi{name}! Aur kuch mann mein ho toh bolo.',style:'Kaunsi saree pehen rahe ho? Colour aur occasion batao, phir blouse aur jhumke saath mein choose karte hain.',praise:'Aapne toh smile kara diya!'},
  Hindi:{hello:'नमस्ते{name}! आज आपका दिन कैसा जा रहा है?',wellbeing:'गपशप के लिए तैयार हूँ! आप कैसे हैं{name}?',thanks:'खुशी हुई{name}!',style:'कौन सी साड़ी पहन रही हैं? उसका रंग और मौका बताइए, फिर साथ में कुछ चुनते हैं।',praise:'आपने तो मुस्कुरा दिया!'},
  Bengali:{hello:'হ্যালো{name}! আজ দিনটা কেমন কাটছে?',wellbeing:'আড্ডার জন্য তৈরি! তুমি কেমন আছ{name}?',thanks:'খুব ভালো লাগল{name}!',style:'কোন শাড়িটা পরবে? রং আর অনুষ্ঠানের কথা বলো।',praise:'তোমার কথায় হেসে ফেললাম!'},
  Tamil:{hello:'வணக்கம்{name}! இன்னைக்கு நாள் எப்படி போகுது?',wellbeing:'பேசத் தயாரா இருக்கேன்! நீங்க எப்படி இருக்கீங்க{name}?',thanks:'மகிழ்ச்சி{name}!',style:'எந்தச் சேலை கட்டப் போறீங்க? நிறமும் என்ன நிகழ்ச்சின்னும் சொல்லுங்க.',praise:'உங்க பேச்சு என்னைச் சிரிக்க வச்சுடுச்சு!'},
  Telugu:{hello:'హాయ్{name}! ఈ రోజు ఎలా గడుస్తోంది?',wellbeing:'కబుర్లు చెప్పడానికి సిద్ధంగా ఉన్నాను! మీరెలా ఉన్నారు{name}?',thanks:'సంతోషం{name}!',style:'ఏ చీర కట్టుకోబోతున్నారు? రంగు, సందర్భం చెప్పండి.',praise:'మీ మాటకు నవ్వొచ్చేసింది!'},
};

export function sakhiQuickReply(message:string, language:SakhiLanguage, name?:string|null, lastAnswer='',contextPiece=false): PitariReply | undefined {
  // Only whole, self-contained turns qualify. A greeting followed by an order or shopping question needs the normal route.
  const words=message.normalize('NFKC').toLowerCase().replace(/[.,!?।،👋🏻🏼🏽🏾🏿🙏😊✨]+/gu,' ').replace(/\s+/g,' ').trim();
  const addressed=words.replace(/^(?:sakhi|सखी|সখী|சகி|సఖి)\s+/u,'').replace(/\s+(?:sakhi|yaar|yar|baby|babe|dear|friend|सखी|সখী|சகி|సఖి)$/u,'');
  let phrase:Phrase;
  if (/^(?:hi+|hey+|hello+|hii+|namaste|namaskar|suno|good morning|good evening|नमस्ते|नमस्कार|हाय|হ্যালো|নমস্কার|வணக்கம்|ஹாய்|నమస్కారం|హాయ్)$/u.test(addressed)) phrase='hello';
  else if (/^(?:how are you(?: doing)?|kaisi ho|kaise ho|कैसी हो|আপনি কেমন আছেন|எப்படி இருக்கீங்க|ఎలా ఉన్నావు)$/u.test(addressed)) phrase='wellbeing';
  else if (/^(?:thanks|thank you(?: so much)?|shukriya|dhanyavaad|धन्यवाद|শুকরিয়া|ধন্যবাদ|நன்றி|ధన్యవాదాలు)$/u.test(addressed)) phrase='thanks';
  else if (!contextPiece && /^(?:help me style a saree|saree kaise style karun)$/u.test(words)) phrase='style';
  else {
    const praise=sakhiCompliment(message);
    if (!praise || praise.remaining) return;
    const voice=language==='English'?'en':language==='Hinglish'?'hinglish':language==='Hindi'?'hi':null;
    if (voice) return {text:replyToCompliment(voice,lastAnswer),links:[]};
    phrase='praise';
  }
  const first=name?.trim().split(/\s+/)[0];
  const greetingName=first && !/^(?:guest|customer|user)$/i.test(first) ? ' '+first : '';
  return {text:phrases[language][phrase].replace('{name}',()=>greetingName),links:[]};
}
