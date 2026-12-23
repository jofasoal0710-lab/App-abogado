/**
 * Dibuja en un lienzo lo que la abogada presenta (un PDF o una imagen del expediente) para que quede en la grabación.
 * El visor del navegador no se puede capturar, así que el documento se pide al servidor (con los mismos permisos que
 * ve el cliente) y se dibuja aquí. Corre solo en el navegador de la abogada y solo mientras se graba.
 */

export type Drawn = { src: CanvasImageSource; w: number; h: number };

type PdfDoc = { getPage(n: number): Promise<PdfPage>; numPages: number; destroy?: () => Promise<void> };
type PdfPage = {
  getViewport(o: { scale: number }): { width: number; height: number };
  render(o: { canvasContext: CanvasRenderingContext2D; viewport: { width: number; height: number }; canvas?: HTMLCanvasElement }): { promise: Promise<void> };
};

const TARGET_W = 1600;

export class PresentRenderer {
  private key = "";
  private pdfKey = "";
  private pdf: PdfDoc | null = null;
  private drawn: Drawn | null = null;
  private busy = false;
  private failedKey = "";
  private disposed = false;

  /** Lo último que se pudo dibujar de lo que se presenta (null mientras carga el primero o si no se pudo). */
  current(): Drawn | null {
    return this.drawn;
  }

  /** Pide (sin esperar) que lo dibujado corresponda a este documento y página. Se puede llamar en cada cuadro. */
  want(url: string, docKey: string, kind: "pdf" | "image", page: number) {
    const key = `${docKey}|${kind === "pdf" ? page : 1}`;
    if (key === this.key) return;
    if (this.busy || key === this.failedKey) return;
    if (!this.key.startsWith(`${docKey}|`)) this.drawn = null; // otro documento: no se deja el anterior a la vista
    this.key = key;
    this.busy = true;
    void this.load(url, docKey, kind, page)
      .then((d) => {
        if (this.disposed) return;
        if (this.key === key) this.drawn = d;
      })
      .catch(() => {
        this.failedKey = key;
        if (this.key === key) this.key = "";
      })
      .finally(() => {
        this.busy = false;
      });
  }

  private async load(url: string, docKey: string, kind: "pdf" | "image", page: number): Promise<Drawn> {
    const clean = url.split("#")[0];
    if (kind === "image") {
      const r = await fetch(clean, { credentials: "same-origin", cache: "no-store" });
      if (!r.ok) throw new Error("imagen");
      const bmp = await createImageBitmap(await r.blob());
      return { src: bmp, w: bmp.width, h: bmp.height };
    }
    if (this.pdfKey !== docKey || !this.pdf) {
      void this.pdf?.destroy?.().catch(() => {});
      this.pdf = null;
      const r = await fetch(clean, { credentials: "same-origin", cache: "no-store" });
      if (!r.ok) throw new Error("pdf");
      const buf = new Uint8Array(await r.arrayBuffer());
      const { getDocumentProxy } = await import("unpdf");
      this.pdf = (await getDocumentProxy(buf)) as unknown as PdfDoc;
      this.pdfKey = docKey;
    }
    const n = Math.min(Math.max(1, page), this.pdf.numPages);
    const pg = await this.pdf.getPage(n);
    const base = pg.getViewport({ scale: 1 });
    const scale = Math.min(2.5, TARGET_W / Math.max(1, base.width));
    const vp = pg.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(vp.width);
    canvas.height = Math.ceil(vp.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("lienzo");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await pg.render({ canvasContext: ctx, viewport: vp, canvas }).promise;
    return { src: canvas, w: canvas.width, h: canvas.height };
  }

  dispose() {
    this.disposed = true;
    this.drawn = null;
    void this.pdf?.destroy?.().catch(() => {});
    this.pdf = null;
  }
}
