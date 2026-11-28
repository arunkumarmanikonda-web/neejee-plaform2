'use client';
import { MessageCircle } from 'lucide-react';
import styles from './Pitari.module.css';

export function SakhiInvitation() {
  return <section className={styles.invitation} aria-label="Meet Sakhi">
    <img className={styles.invitePortrait} src="/sakhi/portrait.webp" width="80" height="80" alt="Sakhi, Neejee’s illustrated shopping companion"/>
    <div><h2>Meet <em>Sakhi</em></h2><p>Looking for a gift, a second opinion on a saree, or news of your order?</p></div>
    <button aria-haspopup="dialog" onClick={()=>window.dispatchEvent(new CustomEvent('neejee:ask-pitari'))}><MessageCircle size={17}/> Chat with Sakhi</button>
  </section>;
}
