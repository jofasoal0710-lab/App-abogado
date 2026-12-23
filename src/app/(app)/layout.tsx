import { restoreTestAlert } from "@/lib/backup-alert";
import { ephemeralStorageWarning } from "@/lib/storage-warning";
import { TiltEffect } from "@/components/tilt-effect";
import { AssistantChat } from "@/components/assistant-chat";
import { CommandPalette } from "@/components/command-palette";
import { KeyboardShortcuts } from "@/components/keyboard-shortcuts";
import { Sidebar, type NavGroup, type NavItem } from "@/components/sidebar";
import { TimerBar } from "@/components/timer/timer-bar";
import { TourRunner } from "@/components/help/tour-runner";
import { headers } from "next/headers";
import { Suspense } from "react";
import { UndoBanner } from "@/components/undo-banner";
import { UsageBeacon } from "@/components/usage-beacon";
import { users } from "@/db/schema";
import { and, eq, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { events } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { TimePromptHost } from "./agenda/complete-control";
import { config } from "@/lib/config";
import { can } from "@/lib/permissions";
import { pendingIntakeCount } from "@/lib/intake-db";
import { currentTheme } from "@/lib/theme-server";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  // Dentro del marco de una cita en video (se presenta el expediente al cliente): solo el contenido, sin menú, buscador ni
  // asistente, para que desde ahí no se pueda ir a otras secciones. La sesión y los permisos se comprueban igual.
  const reqHeaders = await headers();
  if (reqHeaders.get("x-embed") === "1" || reqHeaders.get("sec-fetch-dest") === "iframe") {
    return (
      <main id="contenido" data-embed="true" tabIndex={-1} className="mx-auto max-w-6xl px-4 pb-10 pt-4 outline-none sm:px-6">
        {children}
      </main>
    );
  }
  const theme = await currentTheme();
  // Tareas abiertas asignadas a mí (y si alguna está vencida) para el contador del menú.
  const [myTasks] = await db
    .select({ open: sql<number>`count(*)::int`, overdue: sql<number>`count(*) filter (where ${events.startsAt} < now())::int` })
    .from(events)
    .where(and(eq(events.kind, "tarea"), eq(events.assignedId, user.id), ne(events.status, "hecha")));
  const intakePending = can(user, "solicitudes.gestionar") ? await pendingIntakeCount() : 0;
  // El recorrido de bienvenida se ofrece solo una vez (la primera visita al panel).
  const [seen] = await db.select({ tours: users.toursSeen }).from(users).where(eq(users.id, user.id));
  const autoTour = seen && !seen.tours.includes("bienvenida") ? "bienvenida" : null;
  const restoreAlert = can(user, "equipo.gestionar") ? await restoreTestAlert().catch(() => null) : null;

  const groups: NavGroup[] = [
    { title: null, items: [{ href: "/", label: "Panel", icon: "panel" }] },
    {
      title: "Trabajo diario",
      items: [
        { href: "/expedientes", label: "Expedientes", icon: "expedientes" },
        { href: "/clientes", label: "Mis clientes", icon: "clientes" },
        ...(can(user, "solicitudes.gestionar") ? [{ href: "/solicitudes", label: "Solicitudes", icon: "bandeja", badge: intakePending || undefined, badgeLabel: "pendientes" } satisfies NavItem] : []),
        { href: "/agenda", label: "Control de plazos", icon: "agenda" },
        { href: "/hoy", label: "Hoy", icon: "agenda" },
        { href: "/semana", label: "Mi semana", icon: "agenda" },
        { href: "/pendientes", label: "Pendientes", icon: "tareas" },
        { href: "/tareas", label: "Tareas", icon: "tareas", badge: myTasks?.open || undefined, alert: (myTasks?.overdue ?? 0) > 0 },
        { href: "/horas", label: "Horas", icon: "horas" },
      ],
    },
    {
      title: "Escritos y documentos",
      items: [
        { href: "/formularios", label: "Formularios", icon: "formularios", also: ["/escritos"] },
        { href: "/documentos", label: "Documentos", icon: "documentos" },
      ],
    },
    {
      title: "Consulta",
      items: [
        { href: "/normativa", label: "Normativa", icon: "balanza" },
        { href: "/conocimiento", label: "Conocimiento", icon: "conocimiento" },
        { href: "/herramientas", label: "Herramientas", icon: "calculadora" },
        { href: "/reportes", label: "Reportes", icon: "actividad" },
      ],
    },
    ...(can(user, "notaria.usar") ? [{ title: "Notaría", items: [{ href: "/notaria", label: "Gestor notarial", icon: "notario" }] } satisfies NavGroup] : []),
    ...(can(user, "facturacion.ver") ? [{ title: "Facturación", items: [{ href: "/facturas", label: "Facturas", icon: "facturas" }, { href: "/cobros", label: "Avisos de cobro", icon: "cobro" }, { href: "/tarifario", label: "Tarifario", icon: "calculadora" }] } satisfies NavGroup] : []),
    {
      title: "Administración",
      items: [
        ...(can(user, "plantillas.gestionar") ? [{ href: "/mensajes", label: "Mensajes", icon: "enviar" } satisfies NavItem] : []),
        ...(can(user, "recordatorios.gestionar") ? [{ href: "/recordatorios", label: "Recordatorios", icon: "recordatorios" } satisfies NavItem] : []),
        ...(can(user, "equipo.gestionar") ? [{ href: "/equipo", label: "Equipo", icon: "equipo" } satisfies NavItem] : []),
        ...(can(user, "equipo.gestionar") ? [{ href: "/equipo/carga", label: "Carga de trabajo", icon: "actividad" } satisfies NavItem] : []),
        ...(can(user, "equipo.gestionar") ? [{ href: "/asistente/aprendizaje", label: "Aprendizaje del asistente", icon: "conocimiento" } satisfies NavItem] : []),
        ...(can(user, "seguridad.ver") ? [{ href: "/seguridad", label: "Seguridad", icon: "seguridad" } satisfies NavItem] : []),
        { href: "/papelera", label: "Papelera", icon: "documentos" },
        { href: "/cuenta", label: "Mi cuenta", icon: "cuenta" },
        { href: "/ayuda", label: "Ayuda", icon: "ayuda" },
      ],
    },
  ];

  const initials = user.name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");

  return (
    <div className="min-h-screen lg:flex">
      <a
        href="#contenido"
        className="sr-only z-50 rounded-md bg-surface px-4 py-2 text-sm font-medium text-brand-700 shadow-lg focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
      >
        Saltar al contenido
      </a>
      <Sidebar groups={groups} firmName={config.firmName} firmShortName={config.firmShortName} user={{ name: user.name, roleName: user.roleName, initials }} darkMode={theme.mode === "dark"} />
      <div className="min-w-0 flex-1">
        <TimerBar user={user} />
        {process.env.APP_ENV_LABEL && (
          <div role="status" data-testid="aviso-entorno" className="border-b border-amber-200 bg-amber-100 px-4 py-1.5 text-center text-xs font-semibold text-amber-900">
            Entorno de {process.env.APP_ENV_LABEL.slice(0, 40)}: los datos no son reales.
          </div>
        )}
        {restoreAlert && (
          <div role="alert" data-testid="aviso-restauracion" className="border-b border-red-200 bg-red-50 px-4 py-1.5 text-center text-xs font-semibold text-red-800">
            <a href="/seguridad/respaldos" className="underline">{restoreAlert}</a>
          </div>
        )}
        {can(user, "seguridad.ver") && ephemeralStorageWarning() && (
          <div role="status" data-testid="aviso-almacenamiento" className="border-b border-amber-200 bg-amber-100 px-4 py-1.5 text-center text-xs font-semibold text-amber-900">
            {ephemeralStorageWarning()}
          </div>
        )}
        <main id="contenido" tabIndex={-1} className="mx-auto max-w-6xl px-4 pb-28 pt-6 outline-none sm:px-8 sm:pt-8">
          <Suspense fallback={null}>
            <UndoBanner />
            <TiltEffect />
            <UsageBeacon />
          </Suspense>
          {children}
        </main>
        <AssistantChat />
        <TimePromptHost />
        <Suspense fallback={null}>
          <TourRunner autoStart={autoTour} />
        </Suspense>
        <CommandPalette />
        <KeyboardShortcuts />
      </div>
    </div>
  );
}
