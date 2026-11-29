'use client';
import { MessageCircle } from 'lucide-react';
import styles from './Pitari.module.css';

export function SakhiInvitation() {
  return <section className={styles.invitation} aria-label="Meet Sakhi">
    <img className={styles.invitePortrait} src="/sakhi/sakhi-standing.webp" width={112} height={112} alt="Sakhi waving hello in her plum kurta, with a gold halo and ivory wings"/>
    <div><h2>Meet <em>Sakhi</em></h2><p>Looking for a gift, a second opinion on a saree, or news of your order?</p></div>
    <button aria-haspopup="dialog" onClick={()=>window.dispatchEvent(new CustomEvent('neejee:ask-pitari'))}><MessageCircle size={17}/> Chat with Sakhi</button>
  </section>;
}
