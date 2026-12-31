'use client'
import { createContext, useCallback, useContext, useEffect, useState } from 'react'

const Contexto = createContext<(texto: string, tipo?: 'ok' | 'error') => void>(() => {})
export const useAviso = () => useContext(Contexto)

export function ProveedorAviso({ children }: { children: React.ReactNode }) {
  const [aviso, setAviso] = useState<{ texto: string; tipo: 'ok' | 'error'; n: number } | null>(null)
  const avisar = useCallback((texto: string, tipo: 'ok' | 'error' = 'ok') => setAviso((a) => ({ texto, tipo, n: (a?.n ?? 0) + 1 })), [])
  useEffect(() => { if (!aviso) return; const t = setTimeout(() => setAviso(null), aviso.tipo === 'ok' ? 5000 : 9000); return () => clearTimeout(t) }, [aviso])
  return <Contexto value={avisar}>{children}<div role="status" className="pointer-events-none fixed inset-x-4 bottom-5 z-50 flex justify-center">{aviso && <p className={`rounded-lg px-5 py-3 font-medium text-white shadow-lg ${aviso.tipo === 'ok' ? 'bg-[#0d6b45]' : 'bg-[#b3262c]'}`}>{aviso.texto}</p>}</div></Contexto>
}
