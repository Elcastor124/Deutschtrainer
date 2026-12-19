// La libreta de estudio en las presentaciones HTML (que no se editan: tienen huella). Se añade un <script> justo antes del
// último </body> al servirlas: el servidor en producción (/notebook-embed.js) y Vite en desarrollo (/src/notebook/embed.tsx).
export const NOTEBOOK_EMBED_SRC = '/notebook-embed.js';

export function withNotebook(html: string, src: string = NOTEBOOK_EMBED_SRC): string {
  const tag = `<script type="module" src="${src}"></script>`;
  if (html.includes(tag)) return html;
  const i = html.toLowerCase().lastIndexOf('</body>');
  return i < 0 ? html + tag : html.slice(0, i) + tag + html.slice(i);
}
