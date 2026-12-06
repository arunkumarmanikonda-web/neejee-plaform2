import { cache } from 'react';
import { getSession } from '@/lib/auth';

// Reuse the authenticated lookup only within this server render.
export const getPageSession=cache(getSession);
