export type Occasion = 'birthday' | 'anniversary';
export type ProfileField = Occasion | 'name' | 'email' | 'phone';
export type SakhiWelcome = { name: string; day: string; wish: string; missing: ProfileField[] };
export const profilePrompts: Record<ProfileField,string> = {
  name: 'By the way, what would you like me to call you?',
  email: 'Would you like to add an email to your Neejee profile while you’re here?',
  phone: 'Would you like to add a mobile number to your Neejee profile?',
  birthday: 'I’d love to wish you on your birthday. Which day and month should I remember?',
  anniversary: 'Is there an anniversary you’d like me to remember? Just the day and month will do.',
};
export function monthDay(value: unknown) {
  if (typeof value !== 'string' || !/^\d{2}-\d{2}$/.test(value)) return null;
  const [m,d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(2000,m-1,d));
  return date.getUTCMonth() === m-1 && date.getUTCDate() === d ? value : null;
}
export function welcomeFor(user: {name:string|null;email:string;phone:string|null;dateOfBirth:Date|null;anniversaryAt:Date|null},
  memory: {birthday:string|null;anniversary:string|null}|undefined, now = new Date(),
  linkedContact?: {displayName:string;primaryEmail:string|null;primaryPhone:string|null}|null): SakhiWelcome {
  const fullName=[user.name,linkedContact?.displayName].map(v=>v?.trim()).find(v=>v && !/^(guest|user|customer)$/i.test(v));
  const name=fullName?.split(/\s+/)[0] || '';
  const day = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
  const birthday = user.dateOfBirth?.toISOString().slice(5,10) || memory?.birthday;
  const anniversary = user.anniversaryAt?.toISOString().slice(5,10) || memory?.anniversary;
  const birthdayToday = birthday === day.slice(5), anniversaryToday = anniversary === day.slice(5);
  const dear = name ? ', '+name : '';
  const wish = birthdayToday && anniversaryToday ? 'Happy birthday and happy anniversary'+dear+'! Two reasons to celebrate today. I hope you get to spend it with your favourite people.'
    : birthdayToday ? 'Happy birthday'+dear+'! I hope today has a little of everything you love, and at least one lovely surprise.'
    : anniversaryToday ? 'Happy anniversary'+dear+'! I hope you find a quiet moment to celebrate the memories that make this day yours.' : '';
  const missing: ProfileField[] = [];
  if (!name) missing.push('name');
  if (![user.email,linkedContact?.primaryEmail].some(email=>email && !/^user_\d+@neejee\.local$|^\d+@phone\.neejee\.com$/i.test(email))) missing.push('email');
  if (!user.phone && !linkedContact?.primaryPhone) missing.push('phone');
  if (!birthday) missing.push('birthday');
  if (!anniversary) missing.push('anniversary');
  return {name,day,wish,missing};
}
