"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { checkPassword, hashFormatProblem } from "@/lib/password";
import { createSession, SESSION_COOKIE, SESSION_DAYS } from "@/lib/session";

export async function login(_prev: string | null, form: FormData): Promise<string | null> {
  // El teclado del celular a veces agrega un espacio al final.
  const password = String(form.get("password") ?? "").trim();
  if (!process.env.HARVEY_LOGIN_PASSWORD_HASH) {
    return "Harvey aún no tiene contraseña configurada.";
  }
  if (!password || !checkPassword(password)) {
    const problema = hashFormatProblem();
    console.warn(
      `[login] intento fallido. Formato de HARVEY_LOGIN_PASSWORD_HASH: ${problema ?? "correcto"}`,
    );
    // Pausa para frenar intentos repetidos.
    await new Promise((r) => setTimeout(r, 1200));
    return "Contraseña incorrecta.";
  }
  (await cookies()).set(SESSION_COOKIE, await createSession(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_DAYS * 86400,
  });
  redirect("/");
}

export async function logout() {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/login");
}
