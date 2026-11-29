// Match praise addressed to Sakhi so that descriptions of merchandise keep their meaning.
const praise = /^(?:(?:hey|aww+|wow)[, ]+)?(?:sakhi[, ]+)?(?:(?:you(?:'re| are| look)|u r) (?:(?:really|very|so|absolutely|such a) )*(?:cute|lovely|pretty|beautiful|sweet|adorable|kind|helpful|wonderful|amazing|the best|a star|an angel)|you made my day|your (?:eyes|curls|smile) (?:are|is) (?:so |really )?(?:beautiful|pretty|lovely)|you have (?:such )?(?:beautiful|lovely|pretty) (?:eyes|curls|hair)|i (?:love|like) your (?:smile|curls|hair|eyes)|(?:love|adore) your (?:smile|curls)|(?:tum|aap) (?:bahut |bohot |badi |itni )*(?:pyari|pyaari|acchi|achhi|sundar|cute) (?:ho|hain)|(?:तुम|आप) (?:बहुत |इतनी )*(?:प्यारी|सुंदर|अच्छी) (?:हो|हैं))(?:[, ]+sakhi)?$/iu;

export function sakhiCompliment(message: string) {
  const clauses = message.replace(/’/g, "'").trim().split(/\s*(?:[!?.;।]+|,\s*(?=(?:and |but |can |where |what |how |show |please ))|\s+(?:and|but)\s+(?=(?:can|where|what|how|show|please)\b))\s*/iu).filter(Boolean);
  const isPraise = (clause: string) => praise.test(clause.replace(/[😊💕💛✨❤️🥰😍]+/gu, '').trim());
  if (!clauses.some(isPraise)) return null;
  const remaining = clauses.filter(clause => !isPraise(clause)).join('. ').replace(/^(?:and|but)\s+/i, '');
  return {remaining, language: /[\u0900-\u097f]/.test(message) ? 'hi' : /\b(?:tum|aap)\b/i.test(message) ? 'hinglish' : 'en'} as const;
}

export function replyToCompliment(language: 'hi' | 'hinglish' | 'en', previous: string) {
  const replies = {
    en: ['You made me smile! That was such a sweet thing to say.', 'Aww, thank you! It’s lovely spending a little time with you.'],
    hi: ['आपकी बात सुनकर मेरे चेहरे पर मुस्कान आ गई! इतनी प्यारी बात कहने के लिए शुक्रिया।', 'अरे वाह, शुक्रिया! आपसे बात करके अच्छा लगा।'],
    hinglish: ['Aapne toh mujhe smile kara diya! Itni pyaari baat ke liye shukriya.', 'Aww, shukriya! Aapse baat karke achha laga.'],
  }[language];
  return previous === replies[0] ? replies[1] : replies[0];
}
