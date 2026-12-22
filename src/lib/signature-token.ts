import "server-only";
import { requestForToken } from "./signature";

/** ¿El token abre una solicitud vigente? (Para la ruta de entrada, sin tocar cookies.) */
export const currentSignRequestForToken = (token: string) => requestForToken(token);
