import { DIAS_AVISO, textoAviso } from '@/modules/programaciones/esquema'

export const CasillasAviso = ({ leyenda, elegidos }: { leyenda: string; elegidos: number[] }) => (
  <fieldset><legend className="font-medium">{leyenda}</legend><div className="mt-1 flex flex-wrap gap-x-5">{DIAS_AVISO.map((d) => <label key={d} className="flex min-h-11 items-center gap-2"><input name="reminderDays" type="checkbox" value={d} defaultChecked={elegidos.includes(d)} className="size-5 accent-azul" />{textoAviso(d)}</label>)}</div></fieldset>
)
