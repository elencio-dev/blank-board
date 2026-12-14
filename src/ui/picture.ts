const MAX_SIDE = 1600;
const MAX_FILE = 20 * 1024 * 1024;

export interface Picture {
  src: string;
  width: number;
  height: number;
}

/** What inserting a picture needs from the browser. The app uses the real one; tests pass a fake. */
export interface PictureTools {
  load: (file: Blob) => Promise<Picture>;
}

/**
 * Reads a picture file and re-encodes it (so nothing but plain pixels is kept), shrinking it to at most
 * 1600 px on its long side so the saved board stays small.
 */
export async function loadPicture(file: Blob): Promise<Picture> {
  if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) throw new Error('Formato não suportado. Use PNG, JPG, WebP ou GIF.');
  if (file.size > MAX_FILE) throw new Error('A imagem passa de 20 MB. Reduza-a antes de inserir.');
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error('Não foi possível abrir a imagem. O arquivo pode estar corrompido.');
  }
  try {
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Este navegador não permite preparar a imagem.');
    ctx.drawImage(bitmap, 0, 0, width, height);
    // A photo stays a JPEG; anything that may have transparency stays a PNG.
    const src = file.type === 'image/jpeg' ? canvas.toDataURL('image/jpeg', 0.9) : canvas.toDataURL('image/png');
    return { src, width, height };
  } finally {
    bitmap.close();
  }
}

export const realPictureTools: PictureTools = { load: loadPicture };
