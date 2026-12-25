// Ayudas puras para la cámara (sin dependencias, para poder probarlas).

/** Variantes verticales que se prueban si el navegador entrega una imagen horizontal con el teléfono en vertical (la imagen sale recortada). */
export function portraitFallbacks(): MediaTrackConstraints[] {
  return [
    { width: { ideal: 960 }, height: { ideal: 1280 }, aspectRatio: { ideal: 3 / 4 } },
    { aspectRatio: { exact: 3 / 4 } },
    { width: { ideal: 720 }, height: { ideal: 960 }, aspectRatio: { ideal: 3 / 4 } },
  ];
}

export function sizeLabel(track: MediaStreamTrack | undefined): string | null {
  const st = track?.getSettings?.();
  return st?.width && st?.height ? `${st.width}×${st.height}` : null;
}
