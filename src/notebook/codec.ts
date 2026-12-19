// Compresión de una página: JSON → gzip (CompressionStream, nativo del navegador) → base64. El servidor la descomprime y la valida.
import { validatePageDoc, type PageDoc } from '../../shared/notebooks.ts';

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Blob([bytes as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}
function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function fromBase64(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export async function gzipBase64(text: string): Promise<{ data: string; bytes: number }> {
  const gz = await pipe(new TextEncoder().encode(text), new CompressionStream('gzip'));
  return { data: toBase64(gz), bytes: gz.length };
}
export async function gunzipBase64(data: string): Promise<string> {
  return new TextDecoder().decode(await pipe(fromBase64(data), new DecompressionStream('gzip')));
}

export const encodePage = (doc: PageDoc) => gzipBase64(JSON.stringify(doc));

/** Descomprime y valida (una página guardada por otra versión o manipulada no rompe el editor). */
export async function decodePage(data: string): Promise<PageDoc> {
  let raw: unknown;
  try { raw = JSON.parse(await gunzipBase64(data)); } catch { throw new Error('No se pudo leer la página.'); }
  const v = validatePageDoc(raw);
  if (!v.ok) throw new Error(`La página no es válida: ${v.error}`);
  return v.doc;
}
