import type { NextRequest } from 'next/server';
import { createContentFromRequest } from '@/app/content-http';

export const POST = (request: NextRequest) => createContentFromRequest(request, 'announcement');
