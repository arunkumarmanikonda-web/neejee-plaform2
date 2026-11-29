import styles from './Pitari.module.css';

export type SakhiExpression = 'listening' | 'hello' | 'smile';

export function SakhiAvatar({size, className, expression = 'listening', alt = ''}: {
  size: number; className?: string; expression?: SakhiExpression; alt?: string;
}) {
  const portrait = expression === 'listening' ? 'blink' : expression;
  const still = expression === 'listening' ? 'welcome' : expression;
  return <picture className={styles.portrait}>
    <source media="(prefers-reduced-motion: reduce)" srcSet={'/sakhi/sakhi-'+still+'.webp'}/>
    <img className={className} src={'/sakhi/sakhi-'+portrait+'.webp'} alt={alt} width={size} height={size}/>
  </picture>;
}
