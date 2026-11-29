import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { requireFinancePerm } from '@/lib/finance/roles';
import { fetchPrivateFinanceFile } from '@/lib/storage';

export const dynamic = 'force-dynamic';

export async function GET(_request: Request, props: { params: Promise<{ path: string[] }> }) {
  const access = requireFinancePerm(await getSession(), 'finance.read');
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  const { path } = await props.params;
  const [folder, name] = path;
  if (path.length !== 2 || !/^[a-zA-Z0-9_-]+$/.test(folder) || !/^[a-zA-Z0-9_.-]+$/.test(name) || name.includes('..')) {
    return NextResponse.json({ error: 'Invalid file.' }, { status: 400 });
  }
  try {
    const stored = await fetchPrivateFinanceFile(folder + '/' + name);
    if (!stored.ok) return NextResponse.json({ error: 'File unavailable.' }, { status: stored.status === 404 ? 404 : 502 });
    const type = stored.headers.get('content-type')?.split(';')[0] || '';
    const inline = ['image/jpeg','image/png','image/webp','image/avif','image/gif'].includes(type);
    return new Response(stored.body, { headers: {
      'Content-Type': inline ? type : 'application/octet-stream',
      'Content-Disposition': (inline ? 'inline' : 'attachment') + '; filename="' + name + '"',
      'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "sandbox; default-src 'none'",
    }});
  } catch {
    return NextResponse.json({ error: 'File unavailable.' }, { status: 502 });
  }
}
