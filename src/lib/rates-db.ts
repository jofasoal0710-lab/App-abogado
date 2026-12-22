import { eq } from "drizzle-orm";
import { db } from "@/db";
import { clients } from "@/db/schema";

export async function clientRateOf(clientId: number): Promise<number | null> {
  const [c] = await db.select({ r: clients.hourlyRateCents }).from(clients).where(eq(clients.id, clientId)).limit(1);
  return c?.r ?? null;
}
