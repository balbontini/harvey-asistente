import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySession } from "@/lib/session";

// Todo Harvey queda detrás del login, salvo la página de login
// y los archivos que el celular necesita para instalar la app.
export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const loggedIn = await verifySession(req.cookies.get(SESSION_COOKIE)?.value);

  if (pathname === "/login") {
    return loggedIn ? NextResponse.redirect(new URL("/", req.url)) : NextResponse.next();
  }
  if (!loggedIn) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }
    return NextResponse.redirect(new URL("/login", req.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: [
    // /api/cron (reloj de Supabase) y /api/shopify/webhook (firmado por Shopify)
    // se protegen solos, sin sesión.
    "/((?!_next/static|_next/image|favicon.ico|icon|apple-icon|pwa-icon|manifest.webmanifest|sw.js|offline.html|api/cron/|api/shopify/webhook|api/atajo|api/telegram|api/passkey/entrar).*)",
  ],
};
