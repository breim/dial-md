import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

export const proxy = (request: NextRequest) =>
  request.headers.get('accept')?.includes('text/markdown')
    ? NextResponse.rewrite(new URL('/home.md', request.url))
    : NextResponse.next()

export const config = { matcher: '/' }
