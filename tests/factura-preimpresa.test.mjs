// Facturas en forma libre preimpresa: límite de 10 productos por hoja,
// correlativo y número de control manuales con unicidad, reemisión por hoja
// dañada sin alterar el inventario y limpieza de correlativos al reiniciar BD.
import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { nuevaBaseEnMemoria } from './helpers/db.mjs'
import { reiniciarBaseDeDatos } from '../src/main/db/connection.js'
import { registrarTasa } from '../src/main/services/tasas.service.js'
import { registrarEntrada } from '../src/main/services/inventario.service.js'
import { crearCliente } from '../src/main/services/clientes.service.js'
import * as ventasService from '../src/main/services/ventas.service.js'
import * as configuracionService from '../src/main/services/configuracion.service.js'
import { listarPreciosPorProducto } from '../src/main/services/precios.service.js'
import * as ventasRepo from '../src/main/repositories/ventas.repo.js'
import * as inventarioRepo from '../src/main/repositories/inventario.repo.js'
import { MAX_ITEMS_FACTURA } from '../src/shared/venta.calculo.js'
import { puede } from '../src/shared/permisos.js'

let db = null
afterEach(() => {
  db?.close()
  db = null
})

function prepararBase({ cantidadProductos = 1, stockInicial = 50 } = {}) {
  db?.close()
  db = nuevaBaseEnMemoria()
  const usuarioId = db.prepare("SELECT id FROM usuarios WHERE usuario = 'admin'").get().id
  registrarTasa({ valorBcv: 400, valorUsdt: 410, usuarioId })
  const proveedorId = db.prepare("INSERT INTO proveedores (nombre) VALUES ('Proveedor Test')").run().lastInsertRowid
  const clienteId = crearCliente({
    nombre: 'Cliente Preimpresa',
    tipoDoc: 'V',
    doc: '20123456',
    tel: '0414-1112233',
    direccion: 'Zona Industrial'
  }).id

  const productos = []
  for (let i = 1; i <= cantidadProductos; i++) {
    const productoId = db
      .prepare("INSERT INTO productos (codigo, nombre, unidad_medida) VALUES (?, ?, 'UNIDAD')")
      .run(`REP-${i}`, `Repuesto ${i}`).lastInsertRowid
    registrarEntrada({
      productoId,
      cantidad: stockInicial,
      proveedorId,
      precioCompraUsd: 10 + i,
      usuarioId,
      margenes: []
    })
    const precio = listarPreciosPorProducto(productoId).find((p) => p.tipoPrecioNombre === 'Precio Full')
    productos.push({ productoId, precio })
  }

  return { usuarioId, clienteId, productos }
}

test('límite MAX_ITEMS_FACTURA (12): factura admite hasta 12, rechaza 13; nota de entrega admite 13', () => {
  assert.equal(MAX_ITEMS_FACTURA, 12)
  const { usuarioId, clienteId, productos } = prepararBase({ cantidadProductos: 13, stockInicial: 20 })

  const doceItems = productos.slice(0, 12).map((p) => ({ precioId: p.precio.id, cantidad: 1 }))
  const treceItems = productos.map((p) => ({ precioId: p.precio.id, cantidad: 1 }))

  // Factura con 12 ítems: OK
  const factura12 = ventasService.crearVenta({
    clienteId,
    usuarioId,
    tipoDocumento: 'factura',
    items: doceItems
  })
  assert.equal(factura12.tipo_documento, 'factura')
  assert.equal(ventasRepo.detalleDeVenta(factura12.id).length, 12)

  // Factura con 13 ítems: rechazada
  assert.throws(
    () =>
      ventasService.crearVenta({
        clienteId,
        usuarioId,
        tipoDocumento: 'factura',
        items: treceItems
      }),
    /máximo 12 productos/
  )

  // Nota de entrega con 13 ítems: OK
  const nota13 = ventasService.crearVenta({
    clienteId,
    usuarioId,
    tipoDocumento: 'nota_entrega',
    items: treceItems
  })
  assert.equal(nota13.tipo_documento, 'nota_entrega')
  assert.equal(ventasRepo.detalleDeVenta(nota13.id).length, 13)
})

test('correlativo y número de control manuales: normaliza y avanza ambos sugeridos', () => {
  const { usuarioId, clienteId, productos } = prepararBase()
  const { precio } = productos[0]

  const factura = ventasService.crearVenta({
    clienteId,
    usuarioId,
    tipoDocumento: 'factura',
    numeroTicket: '50',
    numeroControl: '00-000015',
    items: [{ precioId: precio.id, cantidad: 1 }]
  })

  assert.equal(factura.numero_ticket, '0000050')
  assert.equal(factura.numero_control, '00-000015')
  assert.equal(ventasService.obtenerSiguienteCorrelativo('factura'), '0000051')
  assert.equal(ventasService.obtenerSiguienteControl(), '00-000016')
})

test('unicidad: rechaza numeroTicket duplicado y numeroControl duplicado', () => {
  const { usuarioId, clienteId, productos } = prepararBase()
  const { precio } = productos[0]

  ventasService.crearVenta({
    clienteId,
    usuarioId,
    tipoDocumento: 'factura',
    numeroTicket: '50',
    numeroControl: '00-000015',
    items: [{ precioId: precio.id, cantidad: 1 }]
  })

  // Número de factura duplicado (tanto '50' como '0000050')
  assert.throws(
    () =>
      ventasService.crearVenta({
        clienteId,
        usuarioId,
        tipoDocumento: 'factura',
        numeroTicket: '50',
        numeroControl: '00-000016',
        items: [{ precioId: precio.id, cantidad: 1 }]
      }),
    /ya existe/
  )
  assert.throws(
    () =>
      ventasService.crearVenta({
        clienteId,
        usuarioId,
        tipoDocumento: 'factura',
        numeroTicket: '0000050',
        numeroControl: '00-000016',
        items: [{ precioId: precio.id, cantidad: 1 }]
      }),
    /ya existe/
  )

  // Número de control duplicado (tanto '00-000015' como '15' normalizado)
  assert.throws(
    () =>
      ventasService.crearVenta({
        clienteId,
        usuarioId,
        tipoDocumento: 'factura',
        numeroTicket: '51',
        numeroControl: '00-000015',
        items: [{ precioId: precio.id, cantidad: 1 }]
      }),
    /ya fue usado/
  )
  assert.throws(
    () =>
      ventasService.crearVenta({
        clienteId,
        usuarioId,
        tipoDocumento: 'factura',
        numeroTicket: '51',
        numeroControl: '15',
        items: [{ precioId: precio.id, cantidad: 1 }]
      }),
    /ya fue usado/
  )
})

test('reemisión por hoja dañada: anula original, crea reemplazo sin tocar stock y avanza correlativos', () => {
  const { usuarioId, clienteId, productos } = prepararBase({ stockInicial: 50 })
  const { productoId, precio } = productos[0]

  const original = ventasService.crearVenta({
    clienteId,
    usuarioId,
    tipoDocumento: 'factura',
    numeroTicket: '50',
    numeroControl: '00-000015',
    items: [{ precioId: precio.id, cantidad: 2 }]
  })

  assert.equal(original.numero_ticket, '0000050')
  assert.equal(original.numero_control, '00-000015')
  assert.equal(inventarioRepo.saldoActual(productoId), 48, 'stock descontado 50 -> 48')

  const itemsOriginales = ventasRepo.detalleDeVenta(original.id)

  const reemitida = ventasService.reemitirFactura({
    ventaId: original.id,
    nuevoNumeroTicket: '0000051',
    nuevoNumeroControl: '00-000016',
    usuarioId
  })

  // Original queda anulada con motivo mencionando la nueva factura 0000051
  const originalActualizada = ventasRepo.buscarPorId(original.id)
  assert.equal(originalActualizada.estado, 'anulada')
  assert.ok(
    originalActualizada.anulado_motivo && originalActualizada.anulado_motivo.includes('0000051'),
    `motivo debe mencionar 0000051 (fue: ${originalActualizada.anulado_motivo})`
  )

  // Reemplazo queda activa, vinculada y con mismos montos e ítems
  assert.equal(reemitida.estado, 'activa')
  assert.equal(reemitida.numero_ticket, '0000051')
  assert.equal(reemitida.numero_control, '00-000016')
  assert.equal(reemitida.reemplaza_venta_id, original.id)
  assert.equal(reemitida.cliente_id, original.cliente_id)
  assert.equal(reemitida.total_usd, original.total_usd)
  assert.equal(reemitida.total_bs, original.total_bs)
  assert.equal(reemitida.iva_bs, original.iva_bs)
  assert.equal(reemitida.iva_porcentaje, original.iva_porcentaje)

  const itemsReemitida = ventasRepo.detalleDeVenta(reemitida.id)
  assert.equal(itemsReemitida.length, itemsOriginales.length)
  assert.equal(itemsReemitida[0].precio_id, itemsOriginales[0].precio_id)
  assert.equal(itemsReemitida[0].cantidad, itemsOriginales[0].cantidad)
  assert.equal(itemsReemitida[0].precio_unitario_bs, itemsOriginales[0].precio_unitario_bs)
  assert.equal(itemsReemitida[0].subtotal_bs, itemsOriginales[0].subtotal_bs)

  // El inventario permanece intacto en 48 (sin doble descuento ni devolución)
  assert.equal(inventarioRepo.saldoActual(productoId), 48, 'stock debe seguir exactamente en 48')

  // Los siguientes sugeridos avanzan a 0000052 y 00-000017
  assert.equal(ventasService.obtenerSiguienteCorrelativo('factura'), '0000052')
  assert.equal(ventasService.obtenerSiguienteControl(), '00-000017')
})

test('reemisión rechaza factura ya anulada, nota de entrega y número/control duplicado', () => {
  const { usuarioId, clienteId, productos } = prepararBase({ stockInicial: 50 })
  const { precio } = productos[0]

  const factura1 = ventasService.crearVenta({
    clienteId,
    usuarioId,
    tipoDocumento: 'factura',
    numeroTicket: '50',
    numeroControl: '00-000015',
    items: [{ precioId: precio.id, cantidad: 1 }]
  })
  const factura2 = ventasService.crearVenta({
    clienteId,
    usuarioId,
    tipoDocumento: 'factura',
    numeroTicket: '51',
    numeroControl: '00-000016',
    items: [{ precioId: precio.id, cantidad: 1 }]
  })
  const nota = ventasService.crearVenta({
    clienteId,
    usuarioId,
    tipoDocumento: 'nota_entrega',
    items: [{ precioId: precio.id, cantidad: 1 }]
  })

  // Rechaza reemitir nota de entrega
  assert.throws(
    () =>
      ventasService.reemitirFactura({
        ventaId: nota.id,
        nuevoNumeroTicket: '52',
        nuevoNumeroControl: '00-000017',
        usuarioId
      }),
    /Solo se pueden reemitir facturas/
  )

  // Rechaza reemitir con número de factura duplicado
  assert.throws(
    () =>
      ventasService.reemitirFactura({
        ventaId: factura2.id,
        nuevoNumeroTicket: '50',
        nuevoNumeroControl: '00-000017',
        usuarioId
      }),
    /ya existe/
  )

  // Rechaza reemitir con número de control duplicado
  assert.throws(
    () =>
      ventasService.reemitirFactura({
        ventaId: factura2.id,
        nuevoNumeroTicket: '52',
        nuevoNumeroControl: '00-000015',
        usuarioId
      }),
    /ya fue usado/
  )

  // Anular factura1 y verificar que no se puede reemitir una ya anulada
  ventasService.anularVenta(factura1.id, 'Cancelada por cliente', usuarioId)
  assert.throws(
    () =>
      ventasService.reemitirFactura({
        ventaId: factura1.id,
        nuevoNumeroTicket: '52',
        nuevoNumeroControl: '00-000017',
        usuarioId
      }),
    /Solo se pueden reemitir facturas activas/
  )
})

test('reiniciarBaseDeDatos limpia correlativo_control_siguiente y obtenerSiguienteControl vuelve a 00-000001', () => {
  const { usuarioId, clienteId, productos } = prepararBase()
  const { precio } = productos[0]

  ventasService.crearVenta({
    clienteId,
    usuarioId,
    tipoDocumento: 'factura',
    numeroTicket: '50',
    numeroControl: '00-000015',
    items: [{ precioId: precio.id, cantidad: 1 }]
  })

  assert.equal(ventasService.obtenerSiguienteControl(), '00-000016')
  assert.equal(
    db.prepare("SELECT valor FROM configuracion WHERE clave = 'correlativo_control_siguiente'").get()?.valor,
    '00-000016'
  )

  reiniciarBaseDeDatos()

  assert.equal(
    db.prepare("SELECT valor FROM configuracion WHERE clave = 'correlativo_control_siguiente'").get(),
    undefined,
    'correlativo_control_siguiente debe eliminarse al reiniciar BD'
  )
  assert.equal(ventasService.obtenerSiguienteControl(), '00-000001')
  assert.equal(ventasService.obtenerSiguienteCorrelativo('factura'), '0000001')
})

test('eliminarFactura activa: borra factura y detalle, devuelve stock exacto y no deja movimientos huérfanos', () => {
  const { usuarioId, clienteId, productos } = prepararBase({ stockInicial: 50 })
  const { productoId, precio } = productos[0]

  const factura = ventasService.crearVenta({
    clienteId,
    usuarioId,
    tipoDocumento: 'factura',
    items: [{ precioId: precio.id, cantidad: 2 }]
  })

  assert.equal(inventarioRepo.saldoActual(productoId), 48, 'stock debe bajar de 50 a 48')
  assert.equal(
    db.prepare('SELECT COUNT(*) AS n FROM inventario_movimientos WHERE venta_id = ?').get(factura.id).n,
    1
  )

  ventasService.eliminarFactura(factura.id)

  assert.equal(ventasRepo.buscarPorId(factura.id), undefined, 'la factura debe desaparecer de ventas')
  assert.equal(
    db.prepare('SELECT COUNT(*) AS n FROM venta_detalle WHERE venta_id = ?').get(factura.id).n,
    0,
    'venta_detalle debe quedar vacío para esa factura'
  )
  assert.equal(inventarioRepo.saldoActual(productoId), 50, 'el stock debe volver exactamente a 50')
  assert.equal(
    db.prepare('SELECT COUNT(*) AS n FROM inventario_movimientos WHERE venta_id = ?').get(factura.id).n,
    0,
    'no debe quedar movimiento huérfano en inventario_movimientos'
  )
  assert.equal(
    db.prepare('SELECT COUNT(*) AS n FROM inventario_movimientos WHERE producto_id = ?').get(productoId).n,
    1,
    'solo debe permanecer la entrada inicial de inventario'
  )
})

test('eliminarFactura ya anulada: desaparece por completo y el stock sigue exactamente en 50 sin devolución doble', () => {
  const { usuarioId, clienteId, productos } = prepararBase({ stockInicial: 50 })
  const { productoId, precio } = productos[0]

  const factura = ventasService.crearVenta({
    clienteId,
    usuarioId,
    tipoDocumento: 'factura',
    items: [{ precioId: precio.id, cantidad: 2 }]
  })
  assert.equal(inventarioRepo.saldoActual(productoId), 48, 'stock baja de 50 a 48')

  ventasService.anularVenta(factura.id, 'Cancelada por cliente', usuarioId)
  assert.equal(inventarioRepo.saldoActual(productoId), 50, 'anular devuelve stock de 48 a 50')

  ventasService.eliminarFactura(factura.id)

  assert.equal(ventasRepo.buscarPorId(factura.id), undefined, 'la factura anulada debe desaparecer')
  assert.equal(
    db.prepare('SELECT COUNT(*) AS n FROM venta_detalle WHERE venta_id = ?').get(factura.id).n,
    0,
    'venta_detalle debe desaparecer'
  )
  assert.equal(
    db.prepare('SELECT COUNT(*) AS n FROM inventario_movimientos WHERE venta_id = ?').get(factura.id).n,
    0,
    'no debe quedar movimiento de salida huérfano'
  )
  assert.equal(
    db
      .prepare('SELECT COUNT(*) AS n FROM inventario_movimientos WHERE motivo = ?')
      .get(`Anulación ${factura.numero_ticket}`).n,
    0,
    'no debe quedar movimiento de anulación huérfano'
  )
  assert.equal(inventarioRepo.saldoActual(productoId), 50, 'el stock debe seguir exactamente en 50')
})

test('eliminar todas las facturas de prueba y reiniciar correlativo a 1: siguientes facturas salen 0000001/00-000001 y 0000002/00-000002', () => {
  const { usuarioId, clienteId, productos } = prepararBase({ stockInicial: 50 })
  const { precio } = productos[0]

  const f1 = ventasService.crearVenta({
    clienteId,
    usuarioId,
    tipoDocumento: 'factura',
    items: [{ precioId: precio.id, cantidad: 1 }]
  })
  const f2 = ventasService.crearVenta({
    clienteId,
    usuarioId,
    tipoDocumento: 'factura',
    items: [{ precioId: precio.id, cantidad: 1 }]
  })
  assert.equal(f1.numero_ticket, '0000001')
  assert.equal(f2.numero_ticket, '0000002')

  ventasService.eliminarFactura(f1.id)
  ventasService.eliminarFactura(f2.id)

  configuracionService.guardarCorrelativos({ factura: 1 })

  assert.equal(ventasService.obtenerSiguienteCorrelativo('factura'), '0000001')
  assert.equal(ventasService.obtenerSiguienteControl(), '00-000001')

  const nueva1 = ventasService.crearVenta({
    clienteId,
    usuarioId,
    tipoDocumento: 'factura',
    items: [{ precioId: precio.id, cantidad: 1 }]
  })
  const nueva2 = ventasService.crearVenta({
    clienteId,
    usuarioId,
    tipoDocumento: 'factura',
    items: [{ precioId: precio.id, cantidad: 1 }]
  })

  assert.equal(nueva1.numero_ticket, '0000001')
  assert.equal(nueva1.numero_control, '00-000001')
  assert.equal(nueva2.numero_ticket, '0000002')
  assert.equal(nueva2.numero_control, '00-000002')
})

test('restricciones de eliminación definitiva: rechaza nota_entrega y permiso ventas.eliminar exclusivo de sistema', () => {
  const { usuarioId, clienteId, productos } = prepararBase({ stockInicial: 50 })
  const { precio } = productos[0]

  const nota = ventasService.crearVenta({
    clienteId,
    usuarioId,
    tipoDocumento: 'nota_entrega',
    items: [{ precioId: precio.id, cantidad: 1 }]
  })

  assert.throws(
    () => ventasService.eliminarFactura(nota.id),
    /Solo se pueden eliminar facturas/
  )

  assert.equal(puede('sistema', 'ventas.eliminar'), true)
  assert.equal(puede('administrador', 'ventas.eliminar'), false)
  assert.equal(puede('vendedor', 'ventas.eliminar'), false)
})
