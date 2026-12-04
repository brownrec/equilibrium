import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import {
  FACILITATOR_COOKIE,
  FACILITATOR_LOGIN_PATH,
  facilitatorTokenFor,
  getFacilitatorPin,
  isFacilitatorPath,
} from './lib/facilitator-auth'

export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl
  const isRoot = pathname === '/' || pathname === ''

  // Facilitator screens (and the site root, which leads to them) need the PIN.
  if (isRoot || isFacilitatorPath(pathname)) {
    const pin = getFacilitatorPin()
    if (pin) {
      const token = request.cookies.get(FACILITATOR_COOKIE)?.value
      if (!token || token !== (await facilitatorTokenFor(pin))) {
        const url = request.nextUrl.clone()
        url.pathname = FACILITATOR_LOGIN_PATH
        url.search = ''
        url.searchParams.set('next', isRoot ? '/admin/lobby' : `${pathname}${search}`)
        return NextResponse.redirect(url, 307)
      }
    }
  }

  // Redirect root path to admin lobby
  if (isRoot) {
    const url = request.nextUrl.clone()
    url.pathname = '/admin/lobby'
    return NextResponse.redirect(url, 307) // 307 is temporary redirect, forces re-evaluation
  }

  return NextResponse.next()
}

export const config = {
  matcher: [
    '/',
    '/((?!_next/static|_next/image|favicon.ico|.*\\.).*)',
  ],
}
