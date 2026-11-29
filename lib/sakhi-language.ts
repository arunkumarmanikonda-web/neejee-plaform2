export const sakhiLanguages = ['English','Hinglish','Hindi','Bengali','Tamil','Telugu'] as const;
export type SakhiLanguage = typeof sakhiLanguages[number];

export function detectLanguage(text: string): SakhiLanguage | undefined {
  const requested=text.match(/(?:in|speak|use|try|switch to|reply in|baat karo|bolo)\s+(english|hinglish|hindi|bengali|tamil|telugu)\b|\b(english|hinglish|hindi|bengali|tamil|telugu)\s+(?:mein|me|please|please bolo)/i);
  if (requested) return sakhiLanguages.find(l=>l.toLowerCase()===(requested[1]||requested[2]).toLowerCase());
  if (/[\u0900-\u097f]/.test(text)) return 'Hindi';
  if (/[\u0980-\u09ff]/.test(text)) return 'Bengali';
  if (/[\u0b80-\u0bff]/.test(text)) return 'Tamil';
  if (/[\u0c00-\u0c7f]/.test(text)) return 'Telugu';
  if (/\b(?:yaar|yar|shaadi|shadi|shaam|suno|batao|suna[o]?|suniye|mera|meri|mere|mujhe|chahiye|kahan|kaisa|kaise|kaisi|kya|aaj|kal|hai|hain|tum|aap|hoon|bahut|thoda|gupshup|karo|kuch|accha|achha|theek|saree dikhao)\b/i.test(text)) return 'Hinglish';
}

export function chatLanguage(choice: unknown, text: string, history: {question?:unknown}[]): SakhiLanguage {
  if (sakhiLanguages.some(l=>l===choice)) return choice as SakhiLanguage;
  for (const value of [text,...history.slice(-3).reverse().map(t=>t?.question)]) {
    if (typeof value==='string') {const language=detectLanguage(value);if(language)return language;}
  }
  return 'English';
}

export const languageStyle: Record<SakhiLanguage,string> = {
  English:'natural conversational English',
  Hinglish:'natural Roman-script Hinglish, mixing everyday Hindi and English, using aap unless the shopper uses tum. No Devanagari',
  Hindi:'conversational Hindi in Devanagari',Bengali:'conversational Bengali in Bengali script',
  Tamil:'conversational Tamil in Tamil script',Telugu:'conversational Telugu in Telugu script',
};

export const languageNames: Record<SakhiLanguage,string> = {
  English:'English', Hinglish:'Hinglish', Hindi:'हिन्दी', Bengali:'বাংলা', Tamil:'தமிழ்', Telugu:'తెలుగు',
};

type SocialIntent = 'listen' | 'gossip' | 'advice' | 'hello';
const starters: Record<SocialIntent,Record<SakhiLanguage,string>> = {
  listen:{
    English:'I’m listening. What part of today is still on your mind?',
    Hinglish:'Haan, bolo. Aaj kya hua? Aaraam se batao, main sun rahi hoon.',
    Hindi:'हाँ, बताइए। आज क्या हुआ? आराम से कहिए, मैं सुन रही हूँ।',
    Bengali:'বলো, শুনছি। আজকের কোন কথাটা বারবার মনে পড়ছে?',
    Tamil:'சொல்லுங்க, கேட்கிறேன். இன்னைக்கு என்ன நடந்தது?',
    Telugu:'చెప్పండి, వింటున్నాను. ఈ రోజు ఏం జరిగింది?',
  },
  gossip:{
    English:'Chai and a little gupshup? Here’s a wedding debate. If a saree has a dramatic pallu, do the earrings get a night off?',
    Hinglish:'Chai ke saath thodi gupshup? Shaadi mein agar pallu hi showstopper ho, toh jhumke chhutti pe jaayein ya saath mein entry maarein?',
    Hindi:'चाय पर थोड़ी गपशप करें? शादी में अगर पल्लू ही सबकी नज़र खींच ले, तो झुमकों को छुट्टी दें या साथ में चमकने दें?',
    Bengali:'চা আর একটু আড্ডা হোক? বিয়েবাড়িতে আঁচলটাই যদি নজর কাড়ে, সঙ্গে বড় দুল মানাবে?',
    Tamil:'ஒரு டீயோட கொஞ்சம் அரட்டை அடிக்கலாமா? கல்யாணத்துக்கு முந்தானையே ஜொலிச்சா, பெரிய ஜிமிக்கியும் போடலாமா?',
    Telugu:'చాయ్‌తో కాస్త కబుర్లు చెప్పుకుందామా? పెళ్లిలో చీర కొంగే మెరిసిపోతుంటే పెద్ద జుంకాలు కూడా పెట్టుకోవాలంటారా?',
  },
  advice:{
    English:'Tell me the choice you’re weighing. What matters most to you about it?',
    Hinglish:'Kis baat ko lekar uljhan hai? Pehle yeh batao ki tumhare liye sabse zyada maayne kya rakhta hai.',
    Hindi:'किस बात को लेकर उलझन है? आपके लिए उसमें सबसे ज़रूरी क्या है?',
    Bengali:'কী নিয়ে দ্বিধায় আছ? তোমার কাছে কোন দিকটা সবচেয়ে জরুরি?',
    Tamil:'எந்த விஷயத்துல குழப்பமா இருக்கு? உங்களுக்கு அதுல எது முக்கியம்?',
    Telugu:'ఏ విషయం గురించి ఆలోచిస్తున్నారు? అందులో మీకు ముఖ్యమైనది ఏది?',
  },
  hello:{
    English:'Hello! What are we in the mood for today, styling a look or just having a chat?',
    Hinglish:'Arre, hello! Aaj kya mood hai, outfit decide karein ya bas thodi baatein?',
    Hindi:'नमस्ते! आज कैसा मन है, कुछ पहनने के लिए चुनें या बस थोड़ी बातें करें?',
    Bengali:'নমস্কার! আজ কী করতে ইচ্ছে করছে, সাজ নিয়ে কথা নাকি একটু আড্ডা?',
    Tamil:'வணக்கம்! இன்னைக்கு உடை தேர்வு செய்யலாமா, இல்ல கொஞ்சம் பேசலாமா?',
    Telugu:'నమస్కారం! ఈ రోజు ఏం చేద్దాం, దుస్తులు ఎంచుకుందామా లేక కాసేపు కబుర్లు చెప్పుకుందామా?',
  },
};

export function socialIntent(text:string): SocialIntent | undefined {
  if (/\b(?:vent|just listen|listen to me|talk to someone|rough day|bad day|feeling (?:down|sad|lonely)|need a friend|mann (?:udaas|kharab)|mood (?:off|kharab)|meri baat suno|bas suno|baat karni|dil halka)\b|मन उदास|मन खराब|मेरी बात सुन|মন খারাপ|மனசு சரியில்ல|బాధగా ఉంది/i.test(text)) return 'listen';
  if (/\b(?:gossip|gupshup|gup[ -]shup|chit[ -]?chat|spill the tea|chugli|just chat)\b|गपशप|আড্ডা|அரட்டை|కబుర్లు/i.test(text)) return 'gossip';
  if (/\b(?:life advice|personal advice|need (?:some |your )?advice|dilemma|uljhan|salah chahiye)\b|सलाह चाहिए|ব্যক্তিগত পরামর্শ|தனிப்பட்ட ஆலோசனை|ఒక సలహా/i.test(text)) return 'advice';
  if (/^(?:(?:hi|hey|hello|namaste|suno|नमस्ते|নমস্কার|வணக்கம்|నమస్కారం)(?:\s+(?:sakhi|yaar|सखी))?|kaisi ho|how are you)[\s!.?]*$/i.test(text.trim()) || /^(?:(?:please )?(?:speak|reply|talk|switch to) (?:in )?(?:english|hinglish|hindi|bengali|tamil|telugu)|(?:english|hinglish|hindi|bengali|tamil|telugu) (?:mein|me) (?:baat karo|bolo))[\s!.?]*$/i.test(text.trim())) return 'hello';
}
export function socialStarter(intent: SocialIntent, language: SakhiLanguage) { return starters[intent][language]; }
