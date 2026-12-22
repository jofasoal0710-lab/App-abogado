import { storageDriver } from "@/lib/storage";
import { UPLOAD_CATEGORIES } from "@/lib/upload-suggest";
import { MultiUploadForm } from "./multi-upload-form";

export function UploadForm({ matterId }: { matterId: number }) {
  // Con almacenamiento S3 el navegador sube directamente al bucket; con disco local, por el servidor.
  return <MultiUploadForm matterId={matterId} categories={[...UPLOAD_CATEGORIES]} driver={storageDriver() === "s3" ? "s3" : "local"} />;
}
