import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AvisoReloj } from '@/shared/ui/AvisoReloj';
import { signIn } from './authStore';
import { isSupabaseConfigured, supabase } from '@/shared/lib/supabase';
import { verificarSesionAlAbrir } from './entradaAlLogin';
import {
  entrarConBiometria,
  biometriaDisponible,
  ultimoEmailUsado,
  guardarUltimoEmailUsado,
  olvidarUltimoEmailUsado,
} from './webauthn.repository';

export function LoginPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [bioOk, setBioOk] = useState(false);     // el equipo tiene sensor biométrico
  const [bioBusy, setBioBusy] = useState(false);
  const [verClave, setVerClave] = useState(false); // mostrar/ocultar la contraseña
  const [cachedEmail, setCachedEmail] = useState<string | null>(null);

  // ¿Este equipo soporta huella / Windows Hello / Face ID? y carga de último correo usado
  useEffect(() => {
    biometriaDisponible().then(setBioOk).catch(() => setBioOk(false));
    const last = ultimoEmailUsado();
    if (last) setCachedEmail(last);
  }, []);

  async function handleBiometria() {
    setError(null);
    const correo = (email || cachedEmail || '').trim();
    if (!correo) { setError('Escribí tu correo y luego usá la huella.'); return; }
    if (!email && cachedEmail) setEmail(cachedEmail);
    setBioBusy(true);
    try {
      await entrarConBiometria(correo);
      guardarUltimoEmailUsado(correo);
      navigate('/app');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo entrar con huella.');
    } finally {
      setBioBusy(false);
    }
  }

  // Al abrir el login: si YA hay sesión se entra, no se cierra.
  //
  // Antes esta pantalla hacía `signOutLocal()` al montarse para «obligar a
  // autenticarse siempre». Pero el token vive en el storage del navegador, que
  // es COMPARTIDO entre pestañas: abrir el login en otra pestaña —o recargarlo—
  // mataba la sesión de la pestaña donde el usuario estaba trabajando. Para
  // Cada montaje verifica de nuevo (ver verificarSesionAlAbrir): un candado de
  // «ya verifiqué» colgaba el login en el servidor local, por el modo estricto.
  const [verificando, setVerificando] = useState(isSupabaseConfigured);
  // OJO: este efecto NO puede protegerse con un «ya corrí» (useRef). En desarrollo React
  // (StrictMode) monta, desmonta y vuelve a montar: el primer montaje queda cancelado
  // (`vivo = false`) y, si el segundo no corre, nadie apaga «Verificando tu sesión…» y la
  // pantalla se queda así para siempre (pasaba en `npm run dev`). Cada corrida es
  // independiente y su limpieza la cancela; repetir getSession() es inofensivo.
  useEffect(() => {
    if (!isSupabaseConfigured) { setVerificando(false); return; }

    // Si se recupera la sesión o se refresca el token en segundo plano, entrar directo a la app
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      if (s?.user?.id) {
        navigate('/app', { replace: true });
      }
    });

    const cancelarVerif = verificarSesionAlAbrir({
      leerSesion: () => supabase.auth.getSession(),
      entrar: () => navigate('/app', { replace: true }),
      mostrarFormulario: () => setVerificando(false),
      // No llamar a signOutLocal(): la sesión permanece activa al cerrar el navegador
      // hasta que el usuario decida explícitamente cerrar sesión.
      esperaMaximaMs: 4000,
    });

    return () => {
      sub.subscription.unsubscribe();
      cancelarVerif();
    };
  }, [navigate]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!isSupabaseConfigured) {
      setError('Supabase no configurado. Crea .env.local con VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY.');
      return;
    }
    setSubmitting(true);
    setError(null);
    const { error: authError } = await signIn(email, password);
    setSubmitting(false);
    if (authError) {
      setError(authError.message);
      return;
    }
    guardarUltimoEmailUsado(email);
    navigate('/app');
  }

  return (
    <div className="login-page">
      <aside className="login-aside">
        <div
          className="login-aside-content"
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            textAlign: 'center',
            flex: 1,
            gap: '1.5rem',
          }}
        >
          <div className="brand" style={{ flexDirection: 'column', alignItems: 'center', gap: '.75rem' }}>
            <img src="/image.jpeg" alt="MGG" style={{ width: 72, height: 72 }} />
            <div className="brand-text" style={{ alignItems: 'center' }}>
              <strong>MGG</strong>
              <small>Mineral Group Guayana</small>
            </div>
          </div>

          <p className="quote" style={{ maxWidth: 480 }}>
            <strong>Mineral Group Guayana C.A.</strong>
            <br />
            <span className="grad">Empresa líder en la comercialización y exportación de minerales.</span>
            <br />
            <br />
            Bienvenido al Sistema de Gestión de la Empresa.
          </p>
        </div>

        <div className="footnote">
          <span>© Mineral Group Guayana C.A.</span>
          <span>v0.3.0</span>
        </div>
      </aside>

      <div className="login-form-wrap">
        {/* 05-11-2026: con la hora del equipo mal la sesión se cae apenas se entra. */}
        <AvisoReloj style={{ maxWidth: 440, width: '100%' }} />
        {verificando ? (
          <div className="login-form" style={{ display: 'grid', placeItems: 'center', minHeight: '12rem' }}>
            <span className="muted">Verificando tu sesión…</span>
          </div>
        ) : (
        <form className="login-form" onSubmit={handleSubmit}>
          <Link to="/" className="back-link">← Volver al inicio</Link>

          <h1>Iniciar sesión</h1>
          <p className="sub">Ingresa con tu cuenta corporativa MGG.</p>

          {!isSupabaseConfigured && (
            <div className="badge warning" style={{ marginBottom: '1rem', display: 'block', padding: '.6rem .8rem' }}>
              Supabase aún no configurado · revisa .env.local
            </div>
          )}

          {cachedEmail && (
            <div style={{ marginBottom: '.75rem', display: 'flex', alignItems: 'center', gap: '.5rem', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '.78rem', color: 'var(--muted)' }}>Último correo usado:</span>
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '.35rem',
                  padding: '.2rem .55rem',
                  background: 'var(--bg-card, rgba(255,255,255,0.06))',
                  border: '1px solid var(--border)',
                  borderRadius: '999px',
                  fontSize: '.82rem',
                }}
              >
                <button
                  type="button"
                  onClick={() => setEmail(cachedEmail)}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: 'var(--accent, #f59e0b)',
                    cursor: 'pointer',
                    fontWeight: 600,
                    padding: 0,
                    fontSize: 'inherit',
                  }}
                  title="Usar este correo"
                >
                  {cachedEmail}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    olvidarUltimoEmailUsado();
                    setCachedEmail(null);
                  }}
                  title="Olvidar este correo"
                  style={{
                    background: 'none',
                    border: 'none',
                    color: 'var(--muted)',
                    cursor: 'pointer',
                    fontSize: '.75rem',
                    lineHeight: 1,
                    padding: '0 2px',
                  }}
                >
                  ✕
                </button>
              </div>
            </div>
          )}

          <div className="form-row">
            <label htmlFor="email">Correo</label>
            <input
              id="email"
              type="email"
              className="input"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
            />
          </div>

          <div className="form-row">
            <label htmlFor="password">Contraseña</label>
            <div style={{ position: 'relative' }}>
              <input
                id="password"
                type={verClave ? 'text' : 'password'}
                className="input"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                style={{ paddingRight: '2.6rem', width: '100%' }}
              />
              <button
                type="button"
                onClick={() => setVerClave((v) => !v)}
                title={verClave ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                aria-label={verClave ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                aria-pressed={verClave}
                style={{
                  position: 'absolute', top: '50%', right: '.5rem', transform: 'translateY(-50%)',
                  background: 'transparent', border: 'none', cursor: 'pointer', padding: '.25rem',
                  fontSize: '1.05rem', lineHeight: 1, color: 'var(--muted)',
                }}
              >
                {verClave ? '🙈' : '👁️'}
              </button>
            </div>
          </div>

          {error && (
            <div className="badge danger" style={{ display: 'block', padding: '.6rem .8rem', marginBottom: '1rem' }}>
              {error}
            </div>
          )}

          <button type="submit" className="btn btn-primary" style={{ width: '100%', justifyContent: 'center' }} disabled={submitting}>
            {submitting ? 'Ingresando…' : 'Ingresar'}
          </button>

          {bioOk && isSupabaseConfigured && (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: '.6rem', margin: '1rem 0 .8rem', color: 'var(--muted)', fontSize: '.78rem' }}>
                <span style={{ flex: 1, height: 1, background: 'var(--border)' }} />o<span style={{ flex: 1, height: 1, background: 'var(--border)' }} />
              </div>
              <button
                type="button"
                className="btn btn-ghost"
                style={{ width: '100%', justifyContent: 'center', gap: '.5rem' }}
                onClick={handleBiometria}
                disabled={bioBusy || submitting}
                title="Entrar con la huella / Windows Hello / Face ID de este dispositivo"
              >
                {bioBusy ? 'Verificando…' : '🔒 Entrar con huella'}
              </button>
              <div className="login-help" style={{ marginTop: '.5rem' }}>
                Escribí tu correo y usá la huella. Primero hay que activarla desde el sistema, en este mismo equipo.
              </div>
            </>
          )}

          <div className="login-help">
            ¿Sin cuenta? Pídele al administrador que te dé acceso.
          </div>
        </form>
        )}
      </div>
    </div>
  );
}
