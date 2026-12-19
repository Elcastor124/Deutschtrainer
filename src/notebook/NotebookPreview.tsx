// /preview/libreta — vista previa: la vitrina de tapas (todas girando), mandos para ver las animaciones (también a cámara lenta)
// y una presentación de verdad como «clase», con el librito en la esquina. (El montaje definitivo llega en la fase C.)
import { useEffect, useState } from 'react';
import { NotebookDock } from './NotebookDock.tsx';
import { NotebookShowcase } from './NotebookShowcase.tsx';
import { SKINS, skinById, type SkinId } from './skins.ts';

interface Pres { id: string; title: string; file: string }
const send = (name: string, detail?: unknown) => dispatchEvent(new CustomEvent(name, { detail }));

export default function NotebookPreview() {
  const [list, setList] = useState<Pres[]>([]);
  const [file, setFile] = useState('/presentaciones/akkusativ.html');
  const [skin, setSkin] = useState<SkinId>(() => { try { return skinById(localStorage.getItem('dt:nb:skin')).id; } catch { return SKINS[0].id; } });
  const [slow, setSlow] = useState(() => Number(new URLSearchParams(location.search).get('lento')) || 1);
  const pickSkin = (id: SkinId) => { setSkin(id); send('dt:nb-skin', id); };
  useEffect(() => {
    fetch('/presentaciones/catalogo.json').then((r) => r.json()).then((l: Pres[]) => setList(l)).catch(() => setList([]));
  }, []);
  useEffect(() => { send('dt:nb-slow', slow); }, [slow]);
  return (
    <main className="nb-preview">
      <header className="nb-preview-head">
        <p className="dt-eyebrow">Vista previa · Libretas de estudio</p>
        <div className="nb-preview-controls">
          <button type="button" className="dt-btn dt-btn-primary sm" onClick={() => send('dt:nb-open')}>Abrir el libro</button>
          <button type="button" className="dt-btn dt-btn-ghost sm" onClick={() => send('dt:nb-close')}>Cerrarlo</button>
          <label className="nb-preview-check"><input type="checkbox" checked={slow > 1} onChange={(e) => setSlow(e.target.checked ? 6 : 1)} /> Cámara lenta</label>
          <label>Clase:{' '}
            <select value={file} onChange={(e) => setFile(e.target.value)}>
              {(list.length ? list : [{ id: 'akkusativ', title: 'Akkusativ', file }]).map((p) => <option key={p.id} value={p.file}>{p.title}</option>)}
            </select>
          </label>
        </div>
      </header>
      <NotebookShowcase current={skin} onPick={pickSkin} />
      <iframe className="nb-preview-frame" src={file} title="Presentación de ejemplo" />
      <NotebookDock loginHref={`/entrar?volver=${encodeURIComponent('/preview/libreta')}`} />
    </main>
  );
}
