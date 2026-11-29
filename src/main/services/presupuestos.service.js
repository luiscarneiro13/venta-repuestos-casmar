import { presupuestosRepo } from '../repositories/presupuestos.repo.js'
import { actorActual } from './auth.service.js'

const ESTATUS_VALIDOS = new Set(['pendiente', 'aprobado', 'rechazado'])
const r2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100

export const presupuestosService = {
  siguienteCodigo() {
    return presupuestosRepo.siguienteCodigo()
  },

  listar(filtros = {}) {
    return presupuestosRepo.listar(filtros)
  },

  buscarPorId(id) {
    return presupuestosRepo.buscarPorId(id)
  },

  crear(payload = {}) {
    const itemsRaw = Array.isArray(payload.items) ? payload.items : []
    if (itemsRaw.length === 0) {
      throw new Error('El presupuesto debe tener al menos un ítem.')
    }
    const clienteNombre = String(payload.cliente_nombre || '').trim()
    if (!clienteNombre) {
      throw new Error('El nombre del cliente es obligatorio.')
    }

    const tasaBcv = Number(payload.tasa_bcv) || 0
    const ivaPct = Number(payload.iva_porcentaje ?? 16)

    const items = itemsRaw.map((it) => {
      const cantidad = Number(it.cantidad) || 0
      const puUsd = r2(it.precio_unitario_usd || 0)
      if (cantidad <= 0) throw new Error('La cantidad debe ser mayor a 0.')
      if (!String(it.descripcion || '').trim()) {
        throw new Error('Todos los ítems deben tener descripción.')
      }
      const subUsd = r2(cantidad * puUsd)
      const puBs = r2(puUsd * tasaBcv)
      const subBs = r2(cantidad * puBs)
      return {
        producto_id: it.producto_id || null,
        cantidad,
        unidad: String(it.unidad || '').trim() || 'UND',
        descripcion: String(it.descripcion).trim(),
        marca: String(it.marca || '').trim() || null,
        precio_unitario_usd: puUsd,
        subtotal_usd: subUsd,
        precio_unitario_bs: puBs,
        subtotal_bs: subBs
      }
    })

    const subtotalUsd = r2(items.reduce((acc, it) => acc + it.subtotal_usd, 0))
    const ivaUsd = r2(subtotalUsd * (ivaPct / 100))
    const totalUsd = r2(subtotalUsd + ivaUsd)

    const subtotalBs = r2(items.reduce((acc, it) => acc + it.subtotal_bs, 0))
    const ivaBs = r2(subtotalBs * (ivaPct / 100))
    const totalBs = r2(subtotalBs + ivaBs)

    const actor = actorActual()
    const fecha = payload.fecha || new Date().toISOString().slice(0, 10)

    return presupuestosRepo.crear(
      {
        codigo: payload.codigo ? String(payload.codigo).trim() : null,
        cliente_id: payload.cliente_id || null,
        cliente_nombre: clienteNombre,
        cliente_documento: String(payload.cliente_documento || '').trim() || null,
        cliente_direccion: String(payload.cliente_direccion || '').trim() || null,
        cliente_telefono: String(payload.cliente_telefono || '').trim() || null,
        usuario_id: actor?.id ?? null,
        tipo_compra: payload.tipo_compra === 'credito' ? 'credito' : 'contado',
        moneda: payload.moneda === 'bs' ? 'bs' : 'usd',
        fecha,
        tasa_bcv: tasaBcv,
        iva_porcentaje: ivaPct,
        subtotal_usd: subtotalUsd,
        iva_usd: ivaUsd,
        total_usd: totalUsd,
        subtotal_bs: subtotalBs,
        iva_bs: ivaBs,
        total_bs: totalBs,
        observaciones: String(payload.observaciones || '').trim() || null,
        solicitado_por: String(payload.solicitado_por || '').trim() || null,
        aprobado_por: String(payload.aprobado_por || '').trim() || null,
        estatus: 'pendiente'
      },
      items
    )
  },

  actualizarEstatus(id, estatus) {
    if (!ESTATUS_VALIDOS.has(estatus)) {
      throw new Error('Estatus de presupuesto inválido.')
    }
    return presupuestosRepo.actualizarEstatus(id, estatus)
  }
}
