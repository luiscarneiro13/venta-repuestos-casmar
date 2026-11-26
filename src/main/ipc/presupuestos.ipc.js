import { registrar } from './registro.js'
import { presupuestosService } from '../services/presupuestos.service.js'
import { imprimirPresupuesto, descargarPdfPresupuesto } from '../printer/presupuesto.printer.js'
import { obtenerConfiguracion } from '../services/impresora.service.js'

export function registerPresupuestosIpc() {
  registrar('presupuestos:listar', (_e, filtros) => presupuestosService.listar(filtros))
  registrar('presupuestos:buscarPorId', (_e, id) => presupuestosService.buscarPorId(id))
  registrar('presupuestos:crear', (_e, datos) => presupuestosService.crear(datos))
  registrar('presupuestos:actualizarEstatus', (_e, id, estatus) =>
    presupuestosService.actualizarEstatus(id, estatus)
  )
  registrar('presupuestos:imprimir', async (_e, id) => {
    const p = presupuestosService.buscarPorId(id)
    if (!p) throw new Error('Presupuesto no encontrado.')
    const cfg = await obtenerConfiguracion().catch(() => null)
    await imprimirPresupuesto(p, cfg?.nombre_impresora || '')
    return true
  })
  registrar('presupuestos:descargarPdf', async (_e, id) => {
    const p = presupuestosService.buscarPorId(id)
    if (!p) throw new Error('Presupuesto no encontrado.')
    return descargarPdfPresupuesto(p)
  })
}
