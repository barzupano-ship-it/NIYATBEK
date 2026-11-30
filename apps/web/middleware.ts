import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export function middleware(request: NextRequest) {
  if (request.nextUrl.pathname.startsWith('/admin/bracelets')) {
    return NextResponse.redirect(new URL('/admin/sell', request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ['/admin/bracelets/:path*'],
};
