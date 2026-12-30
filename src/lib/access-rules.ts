/**
 * Reglas de acceso (puras, sin base de datos).
 * Las versiones SQL equivalentes están en access.ts (matterAccessSql / clientAccessSql): deben decir siempre lo mismo.
 */
import { can, type PermissionHolder } from "./permissions";

export type AccessUser = { id: number } & PermissionHolder;
export type MatterVisibility = "abierto" | "restringido" | "confidencial";
export type ClientVisibility = "abierto" | "confidencial";
export type AccessMatter = { visibility: MatterVisibility; responsibleId: number | null };

export const ACCESS_DENIED = "No puedes modificar este expediente: no tienes acceso o es de otra persona y solo puedes verlo. Si es de otra persona, pide acceso desde su ficha.";
export const CLIENT_ACCESS_DENIED = "No tienes acceso a este cliente.";

/**
 * ¿Puede este usuario ver el expediente y todo lo que cuelga de él?
 *  - abierto: todo el mundo.
 *  - restringido: responsable, miembros y quien tenga el permiso «ver restringidos».
 *  - confidencial: solo responsable y miembros (ningún permiso da atajo).
 */
export function hasMatterAccess(user: AccessUser, matter: AccessMatter, memberIds: readonly number[]): boolean {
  if (matter.visibility === "abierto") return true;
  if (matter.visibility === "restringido" && can(user, "expedientes.ver_restringidos")) return true;
  return matter.responsibleId === user.id || memberIds.includes(user.id);
}

/** Duraciones que puede elegir quien aprueba un pedido de acceso para editar. */
export const GRANT_DURATIONS = {
  "24h": { label: "24 horas", hours: 24 },
  "7d": { label: "7 días", hours: 24 * 7 },
  siempre: { label: "Hasta que yo lo revoque", hours: null },
} as const;
export type GrantDuration = keyof typeof GRANT_DURATIONS;

/** Mensaje cuando alguien que solo puede ver intenta modificar. */
export const WRITE_DENIED = "Este expediente es de otra persona y solo puedes verlo. Pide acceso desde su ficha para poder modificarlo.";

/**
 * ¿Puede MODIFICAR (y descargar) el expediente? Se evalúa después de saber que puede verlo. Puede quien lo lleva, sus miembros,
 * quien tenga el permiso de gestionar el acceso (administración, con registro de lo que abre) y quien tenga un pedido de acceso
 * aprobado y vigente. Un expediente sin responsable lo puede modificar cualquiera que lo vea (como siempre).
 * Debe decir lo mismo que matterWriteSql() en matter-write.ts.
 */
export function canWriteMatter(
  user: AccessUser,
  matter: Pick<AccessMatter, "responsibleId">,
  opts: { memberIds: readonly number[]; hasActiveGrant: boolean },
): boolean {
  if (matter.responsibleId === null || matter.responsibleId === user.id) return true;
  if (can(user, "expedientes.gestionar_acceso")) return true;
  return opts.memberIds.includes(user.id) || opts.hasActiveGrant;
}

/** ¿Sigue vigente un permiso aprobado? */
export function grantIsActive(g: { status: string; expiresAt: Date | null }, now: Date = new Date()): boolean {
  return g.status === "aprobada" && (g.expiresAt === null || g.expiresAt.getTime() > now.getTime());
}

/** Fecha de vencimiento de un permiso según la duración elegida (null = sin vencimiento). */
export function grantExpiry(duration: GrantDuration, now: Date = new Date()): Date | null {
  const h = GRANT_DURATIONS[duration].hours;
  return h === null ? null : new Date(now.getTime() + h * 3_600_000);
}

/**
 * ¿Puede cambiar la visibilidad, el responsable y los miembros? El responsable, o quien tenga el
 * permiso «gestionar el acceso de cualquier expediente». Se evalúa siempre DESPUÉS de comprobar el
 * acceso: sin acceso a un expediente confidencial ni siquiera se llega a esta pregunta.
 */
export function canManageMatterAccess(user: AccessUser, matter: Pick<AccessMatter, "responsibleId">): boolean {
  return can(user, "expedientes.gestionar_acceso") || matter.responsibleId === user.id;
}

/**
 * ¿Ve el cliente? Si es abierto, todos. Si es confidencial: quien lo dio de alta o quien tenga
 * acceso a alguno de sus expedientes. Los administradores no tienen atajo.
 */
export function hasClientAccess(
  user: Pick<AccessUser, "id">,
  client: { visibility: ClientVisibility; createdById: number | null },
  hasAccessibleMatter: boolean,
): boolean {
  return client.visibility === "abierto" || client.createdById === user.id || hasAccessibleMatter;
}

/** Los expedientes de un cliente confidencial nunca pueden ser abiertos. */
export function minimumMatterVisibility(client: { visibility: ClientVisibility }, requested: MatterVisibility): MatterVisibility {
  return client.visibility === "confidencial" && requested === "abierto" ? "restringido" : requested;
}

/** Personas activas que conservan el expediente por derecho propio (responsable y miembros). */
export function activeHolderIds(
  responsible: { id: number; active: boolean } | null,
  members: readonly { id: number; active: boolean }[],
): number[] {
  const ids = new Set<number>();
  if (responsible?.active) ids.add(responsible.id);
  for (const m of members) if (m.active) ids.add(m.id);
  return [...ids];
}

/** Quién, de entre los candidatos, NO puede ver el expediente (para reasignar sus eventos). */
export function usersWithoutAccess<T extends AccessUser>(
  matter: AccessMatter,
  memberIds: readonly number[],
  candidates: readonly T[],
): T[] {
  return candidates.filter((u) => !hasMatterAccess(u, matter, memberIds));
}

export const VISIBILITY_LABELS: Record<MatterVisibility, string> = {
  abierto: "Abierto",
  restringido: "Restringido",
  confidencial: "Confidencial",
};

/** Texto del historial de acceso. */
export function describeVisibility(v: MatterVisibility): string {
  if (v === "confidencial") return "confidencial (solo responsable y miembros; ni los administradores)";
  if (v === "restringido") return "restringido (solo responsable, miembros y quien pueda ver los restringidos)";
  return "abierto (todo el equipo)";
}
