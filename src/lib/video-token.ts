import "server-only";
import { createHash, randomBytes } from "node:crypto";

/** Token del enlace del cliente (32 bytes aleatorios) y su hash: en la base de datos solo se guarda el hash. */
export const newRoomToken = () => randomBytes(32).toString("base64url");
export const hashRoomToken = (t: string) => createHash("sha256").update(t).digest("hex");
