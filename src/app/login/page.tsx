import type { Metadata } from "next";
import { PasswordInput } from "@/components/password-input";
import { Icon } from "@/components/icons";
import { ActionForm, SubmitButton } from "@/components/form";
import { Field } from "@/components/ui";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { config } from "@/lib/config";
import { safeNext } from "@/lib/safe-redirect";
import { headers } from "next/headers";
import { Turnstile } from "@/components/turnstile";
import { turnstileSiteKey } from "@/lib/turnstile-core";
import { LoginScene } from "@/components/login-scene";
import { TiltEffect } from "@/components/tilt-effect";
import { loginAction } from "./actions";

export const metadata: Metadata = { title: "Iniciar sesión" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; aviso?: string }>;
}) {
  const { next, aviso } = await searchParams;
  // Quien ya tiene sesión no necesita ver el login (y si debe cambiar la contraseña, va a hacerlo).
  const user = await getSessionUser();
  if (user?.mustChangePassword) redirect("/cambiar-contrasena");
  if (user) redirect(safeNext(next));
  const siteKey = turnstileSiteKey();
  const nonce = siteKey ? ((await headers()).get("x-nonce") ?? undefined) : undefined;
  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-brand-700 px-4 py-10" style={{ backgroundImage: "radial-gradient(60rem 36rem at 50% -10%, color-mix(in oklab, var(--color-brand-500) 55%, transparent), transparent 70%), radial-gradient(40rem 30rem at 90% 110%, color-mix(in oklab, var(--color-brand-900) 70%, transparent), transparent 70%)" }}>
      <LoginScene />
      <TiltEffect />
      <div className="page-enter relative z-10 w-full max-w-sm">
        <div className="mb-8 text-center">
          <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-white text-brand-700 shadow-lg shadow-black/25 ring-4 ring-white/15">
            <Icon name="balanza" className="h-6 w-6" />
          </span>
          <p className="font-serif text-3xl font-semibold text-white">{config.firmName}</p>
          <p className="mt-1 text-sm text-white/80">Acceso al sistema de gestión</p>
        </div>
        <div className="card card-pad shadow-xl shadow-brand-900/30" data-tilt>
          {aviso === "codigos" && (
            <p role="alert" className="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
              Demasiados códigos incorrectos. Espera 15 minutos y vuelve a entrar.
            </p>
          )}
          {aviso === "caducado" && (
            <p role="status" className="mb-4 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              El segundo paso caducó (dura 5 minutos). Escribe tu correo y tu contraseña otra vez para recibir un código nuevo.
            </p>
          )}
          <ActionForm action={loginAction} className="space-y-4">
            <input type="hidden" name="next" value={next ?? ""} />
            <Field label="Correo electrónico">
              <input className="input" type="email" name="email" autoComplete="username" required autoFocus />
            </Field>
            <Field label="Contraseña">
              <PasswordInput name="password" autoComplete="current-password" required />
            </Field>
            {siteKey && <Turnstile siteKey={siteKey} action="login" nonce={nonce} />}
            <SubmitButton className="btn-primary w-full" pendingText="Entrando…">
              Entrar
            </SubmitButton>
          </ActionForm>
        </div>
      </div>
    </main>
  );
}
