// /preview/libreta — vista previa: la vitrina de tapas (todas girando), mandos para ver las animaciones (también a cámara lenta)
// y una presentación de verdad como «clase», con el librito en la esquina. (El montaje definitivo llega en la fase C.)
import { useEffect, useRef, useState } from 'react';
import { skinColors } from './skins.ts';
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
  // ?tapas=fuego,kernel → lupa: solo esas tapas, en grande (para revisarlas).
  const [lupa] = useState(() => (new URLSearchParams(location.search).get('tapas') ?? '').split(',').filter(Boolean).map((id) => SKINS.find((k) => k.id === id)).filter((k): k is (typeof SKINS)[number] => !!k));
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
      {lupa.length
        ? <CoverWall skins={lupa} />
        : <>
          <NotebookShowcase current={skin} onPick={pickSkin} />
          <iframe className="nb-preview-frame" src={file} title="Presentación de ejemplo" />
          <NotebookDock loginHref={`/entrar?volver=${encodeURIComponent('/preview/libreta')}`} />
        </>}
    </main>
  );
}

/** ?tapas=a,b,c → muro: esas tapas de frente y en grande (mismo shader), para revisar el dibujo con calma. */
function CoverWall({ skins }: { skins: (typeof SKINS)[number][] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let off: (() => void) | null = null, live = true;
    import('./scene3d.ts').then(({ createCoverWall }) => {
      if (!live || !ref.current) return;
      const w = createCoverWall(ref.current, skins.map((s) => ({ skin: s, colors: skinColors(s) })), Math.min(3, skins.length));
      off = () => w.dispose();
    });
    return () => { live = false; off?.(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <section aria-label="Muro de tapas">
      <p className="dt-eyebrow">{skins.map((s) => s.name).join(' · ')}</p>
      <canvas ref={ref} style={{ width: '100%', display: 'block' }} />
    </section>
  );
}
