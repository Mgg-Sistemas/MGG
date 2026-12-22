import { CargaModulo } from '@/shared/ui/CargaModulo';
import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useSession } from './authStore';

export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { session, loading } = useSession();
  if (loading) return <CargaModulo tipo="tarjetas" etiqueta={"Cargando…"} />;
  if (!session) return <Navigate to="/login" replace />;
  return <>{children}</>;
}
