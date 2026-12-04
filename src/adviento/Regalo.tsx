// /regalo/CODIGO — quien abre la puerta de Nikolaus regala una semana de Plus a UN amigo nuevo.
// Esta es la página que ve el amigo: guarda el código y le lleva a crear cuenta (se aplica solo al registrarse).
import { useEffect, useState, type MouseEvent } from 'react';
import { cachedAlias, playRequest } from '../play-client.ts';
import { navigate } from '../util.ts';
import { setPendingGift } from './advent-client.ts';
import './adviento.css';

const go = (path: string) => (e: MouseEvent) => { e.preventDefault(); navigate(path); };

export function Regalo({ code }: { code: string }) {
  const [gift, setGift] = useState<{ ok: boolean; alias?: string; days?: number; used?: boolean } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const logged = !!cachedAlias();
  useEffect(() => {
    fetch(`/api/advent/gift/check?code=${encodeURIComponent(code)}`).then((r) => r.json()).then((x) => {
      setGift(x); if (x.ok && !x.used) setPendingGift(code);
    }).catch(() => setGift({ ok: false }));
  }, [code]);
  // Con sesión abierta: si la cuenta es nueva (48 h), el regalo se puede usar aquí mismo.
  const claim = async () => {
    setBusy(true); setErr(null);
    try { await playRequest('/api/advent/gift/claim', { code }); navigate('/adviento'); }
    catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const next = '/registro?volver=/adviento';
  return (
    <main className="dt-page adv-gift-page" data-regalo="">
      <section className="adv-gift-hero">
        <p className="dt-eyebrow" lang="de">Nikolaus · Geschenk</p>
        {!gift ? <div className="adv-skel" aria-busy="true" />
          : gift.ok && !gift.used ? <>
            <h1><b>{gift.alias}</b> te regala <span className="gold">una semana de Plus</span><b className="dt-punkt">.</b></h1>
            <p className="adv-lead">Es su regalo de Nikolaus del calendario de Adviento. Crea tu cuenta gratis con este enlace y, en cuanto hagas tu primera práctica, se activan <b>{gift.days} días de Deutschtrainer Plus</b>: Klaus, todo el curso de alemán y práctica sin límite.</p>
            {logged
              ? <><div className="adv-row"><button type="button" className="btn primary" disabled={busy} onClick={() => void claim()} data-regalo-claim="">{busy ? 'Un momento…' : 'Usar mi regalo'}</button><a className="btn ghost" href="/adviento" onClick={go('/adviento')}>Ver el calendario</a></div>
                <p className="adv-note">Ya tienes una cuenta en este navegador. El regalo vale para cuentas nuevas (primeras 48 horas).</p></>
              : <div className="adv-row"><a className="btn primary" href={next} onClick={go(next)} data-regalo-register="">Crear mi cuenta gratis</a><a className="btn ghost" href="/" onClick={go('/')}>Ver la web primero</a></div>}
            {err && <p className="libre-err" role="alert">{err}</p>}
            <p className="adv-code">Regalo <b>{code.toUpperCase()}</b> · solo un alias y una contraseña, sin correo</p>
          </> : gift.ok ? <>
            <h1>Este regalo ya tiene dueño<b className="dt-punkt">.</b></h1>
            <p className="adv-lead">El regalo de <b>{gift.alias}</b> valía para una sola persona y ya lo ha usado alguien. Puedes crear tu cuenta gratis igualmente y abrir tu propio calendario de Adviento.</p>
            <div className="adv-row"><a className="btn primary" href={next} onClick={go(next)}>Crear cuenta gratis</a><a className="btn ghost" href="/adviento" onClick={go('/adviento')}>Ver el calendario</a></div>
          </> : <>
            <h1>Este regalo no existe<b className="dt-punkt">.</b></h1>
            <p className="adv-lead">Puede que el enlace esté mal copiado. Pídele a tu amigo que te lo envíe otra vez, o crea tu cuenta igualmente.</p>
            <div className="adv-row"><a className="btn primary" href="/registro" onClick={go('/registro')}>Crear cuenta</a></div>
          </>}
      </section>
      <div className="adv-gift-art" aria-hidden="true"><img src="/adviento/nikolaus.webp" width="360" height="360" alt="" /></div>
    </main>
  );
}
