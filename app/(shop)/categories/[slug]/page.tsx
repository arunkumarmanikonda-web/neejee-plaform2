import { permanentRedirect, redirect } from 'next/navigation';
import { findCategoryRedirect } from '@/lib/catalog/category-redirect';
import CategoryListing from './CategoryListing';

export const dynamic = 'force-dynamic';

export default async function CategoryPage({params,searchParams}: {
  params:Promise<{slug:string}>;
  searchParams:Promise<Record<string,string|string[]|undefined>>;
}) {
  const {slug}=await params;
  const rule=await findCategoryRedirect(slug).catch(()=>null);
  if (rule) {
    const query=new URLSearchParams();
    for (const [key,value] of Object.entries(await searchParams)) {
      if (value!==undefined) for(const entry of Array.isArray(value)?value:[value]) query.append(key,entry);
    }
    const destination='/categories/'+rule.toSlug+(query.size?'?'+query:'');
    if (rule.permanent) permanentRedirect(destination);
    redirect(destination);
  }
  return <CategoryListing/>;
}
