'use client'
export default function Fallo({ reset }: { error: Error; reset: () => void }) {
  return <div role="alert" className="panel max-w-lg p-6"><h1 className="text-xl font-bold">No pudimos cargar tus datos</h1><p className="mt-2 text-tenue">Tu información no cambió. Intenta de nuevo en un momento.</p><button className="boton mt-5" onClick={reset}>Reintentar</button></div>
}
