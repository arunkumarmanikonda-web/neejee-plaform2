import Image from 'next/image';
import type { CSSProperties } from 'react';

type Props={className?:string;onError?:()=>void;src:string;alt:string;width:number;height:number;sizes:string;priority?:boolean;loading?:'lazy'|'eager';style?:CSSProperties};
export function PublicShopImage({sizes,priority=false,...props}:Props) {
  const optimizable=/^\/(?!\/)/.test(props.src) || /^https:\/\/[^/]+\.supabase\.co\/storage\/v1\/object\/public\//i.test(props.src);
  return <Image {...props} sizes={sizes} unoptimized={!optimizable} priority={priority} decoding="async" draggable={false}/>;
}
