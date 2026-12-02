// Correlativos de documentos:
// - Facturas: 0000001, 0000002, … (7 dígitos, sin prefijo T-)
// - Notas de entrega: NE-0001, NE-0002, …
// - Presupuestos: 0001, 0002, …
// - Migración 031_correlativo_sin_t.sql: limpia T-0001 → 0001 en facturas
//   sin tocar NE-0001, seeds históricos (T-A0001) ni causar colisiones.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, test } from 'node:test'
import { nuevaBaseEnMemoria } from './helpers/db.mjs'
import { registrarTasa } from '../src/main/services/tasas.service.js'
import { registrarEntrada } from '../src/main/services/inventario.service.js'
import { crearCliente } from '../src/main/services/clientes.service.js'
import * as ventasService from '../src/main/services/ventas.service.js'
import * as configuracionService from '../src/main/services/configuracion.service.js'
import { listarPreciosPorProducto } from '../src/main/services/precios.service.js'
import { presupuestosService } from '../src/main/services/presupuestos.service.js'
import { reiniciarBaseDeDatos } from '../src/main/db/connection.js'

const migracion031Path = join(
  dirname(fileURLToPath(import.meta.url)),
  '../src/main/db/migrations/031_correlativo_sin_t.sql'
)

let db = null
afterEach(() => {
  db?.close()
  db = null
})

function prepararVenta() {
  db = nuevaBaseEnMemoria()
  const usuarioId = db.prepare("SELECT id FROM usuarios WHERE usuario = 'admin'").get().id
  registrarTasa({ valorBcv: 100, valorUsdt: 120, usuarioId })
  const productoId = db.prepare("INSERT INTO productos (codigo, nombre) VALUES ('COR-1', 'Repuesto')").run().lastInsertRowid
  const proveedorId = db.prepare("INSERT INTO proveedores (nombre) VALUES ('Prov')").run().lastInsertRowid
  registrarEntrada({ productoId, cantidad: 20, proveedorId, precioCompraUsd: 10, usuarioId, margenes: [] })
  const precio = listarPreciosPorProducto(productoId).find((p) => p.tipoPrecioNombre === 'Precio Full')
  const clienteId = crearCliente({ nombre: 'Cliente Correlativo' }).id
  return { usuarioId, clienteId, precio }
}

test('ventasService.obtenerSiguienteCorrelativo devuelve 0000001 / NE-0001 y se incrementa al crear ventas', () => {
  const { usuarioId, clienteId, precio } = prepararVenta()

  assert.equal(ventasService.obtenerSiguienteCorrelativo(), '0000001')
  assert.equal(ventasService.obtenerSiguienteCorrelativo('factura'), '0000001')
  assert.equal(ventasService.obtenerSiguienteCorrelativo('nota_entrega'), 'NE-0001')

  const f1 = ventasService.crearVenta({
    clienteId,
    usuarioId,
    tipoDocumento: 'factura',
    items: [{ precioId: precio.id, cantidad: 1 }]
  })
  assert.equal(f1.numero_ticket, '0000001')
  assert.equal(ventasService.obtenerSiguienteCorrelativo('factura'), '0000002')
  assert.equal(ventasService.obtenerSiguienteCorrelativo('nota_entrega'), 'NE-0001')

  const n1 = ventasService.crearVenta({
    clienteId,
    usuarioId,
    tipoDocumento: 'nota_entrega',
    items: [{ precioId: precio.id, cantidad: 1 }]
  })
  assert.equal(n1.numero_ticket, 'NE-0001')
  assert.equal(ventasService.obtenerSiguienteCorrelativo('nota_entrega'), 'NE-0002')
  assert.equal(ventasService.obtenerSiguienteCorrelativo('factura'), '0000002')

  const f2 = ventasService.crearVenta({
    clienteId,
    usuarioId,
    tipoDocumento: 'factura',
    items: [{ precioId: precio.id, cantidad: 1 }]
  })
  assert.equal(f2.numero_ticket, '0000002')
  assert.equal(ventasService.obtenerSiguienteCorrelativo('factura'), '0000003')

  assert.throws(() => ventasService.obtenerSiguienteCorrelativo('presupuesto'), /tipo de documento/)
})

test('presupuestosService.siguienteCodigo devuelve 0001 y se incrementa al crear presupuestos', () => {
  db = nuevaBaseEnMemoria()

  assert.equal(presupuestosService.siguienteCodigo(), '0001')

  const p1 = presupuestosService.crear({
    cliente_nombre: 'Taller Central',
    tasa_bcv: 100,
    iva_porcentaje: 16,
    items: [{ cantidad: 2, descripcion: 'Filtro de aceite', precio_unitario_usd: 15 }]
  })
  assert.equal(p1.codigo, '0001')
  assert.equal(presupuestosService.siguienteCodigo(), '0002')

  const p2 = presupuestosService.crear({
    cliente_nombre: 'Taller Norte',
    tasa_bcv: 100,
    iva_porcentaje: 16,
    items: [{ cantidad: 1, descripcion: 'Bujía', precio_unitario_usd: 8 }]
  })
  assert.equal(p2.codigo, '0002')
  assert.equal(presupuestosService.siguienteCodigo(), '0003')
})

test('migración 031_correlativo_sin_t limpia T-0001 en facturas sin alterar NE-0001 ni T-A0001', () => {
  db = nuevaBaseEnMemoria()
  const usuarioId = db.prepare("SELECT id FROM usuarios WHERE usuario = 'admin'").get().id
  const clienteId = crearCliente({ nombre: 'Cliente Migración' }).id

  const insertarVenta = db.prepare(`
    INSERT INTO ventas (numero_ticket, cliente_id, usuario_id, tasa_valor, tasa_bcv, tasa_usdt,
                        metodo_pago, tipo_documento, total_usd, total_bs, total_usdt)
    VALUES (?, ?, ?, 100, 100, 120, 'bs', ?, 10, 1000, 8.33)
  `)

  const idFactura1 = insertarVenta.run('T-0001', clienteId, usuarioId, 'factura').lastInsertRowid
  const idFactura2 = insertarVenta.run('T-0042', clienteId, usuarioId, 'factura').lastInsertRowid
  const idNota = insertarVenta.run('NE-0001', clienteId, usuarioId, 'nota_entrega').lastInsertRowid
  const idSeed = insertarVenta.run('T-A0001', clienteId, usuarioId, 'factura').lastInsertRowid
  // Colisión: ya existe '0005' y también 'T-0005' → la migración no debe fallar ni pisarlo.
  const idExistente = insertarVenta.run('0005', clienteId, usuarioId, 'factura').lastInsertRowid
  const idColision = insertarVenta.run('T-0005', clienteId, usuarioId, 'factura').lastInsertRowid

  const sql = readFileSync(migracion031Path, 'utf8')
  db.exec(sql)

  const leer = (id) => db.prepare('SELECT numero_ticket FROM ventas WHERE id = ?').get(id).numero_ticket
  assert.equal(leer(idFactura1), '0001')
  assert.equal(leer(idFactura2), '0042')
  assert.equal(leer(idNota), 'NE-0001')
  assert.equal(leer(idSeed), 'T-A0001')
  assert.equal(leer(idExistente), '0005')
  assert.equal(leer(idColision), 'T-0005')
})

test('configuracionService.obtenerCorrelativos en BD limpia devuelve 1 y formatos iniciales', () => {
  db = nuevaBaseEnMemoria()

  assert.deepEqual(configuracionService.obtenerCorrelativos(), {
    factura: 1,
    nota_entrega: 1,
    presupuesto: 1,
    factura_formato: '0000001',
    nota_entrega_formato: 'NE-0001',
    presupuesto_formato: '0001'
  })
})

test('configuracionService.guardarCorrelativos configura el siguiente correlativo y avanza al emitir documentos', () => {
  const { usuarioId, clienteId, precio } = prepararVenta()

  const guardado = configuracionService.guardarCorrelativos({
    factura: 4501,
    nota_entrega: 120,
    presupuesto: 50
  })
  assert.deepEqual(guardado, {
    factura: 4501,
    nota_entrega: 120,
    presupuesto: 50,
    factura_formato: '0004501',
    nota_entrega_formato: 'NE-0120',
    presupuesto_formato: '0050'
  })

  assert.equal(ventasService.obtenerSiguienteCorrelativo('factura'), '0004501')
  assert.equal(ventasService.obtenerSiguienteCorrelativo('nota_entrega'), 'NE-0120')
  assert.equal(presupuestosService.siguienteCodigo(), '0050')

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
  assert.equal(f1.numero_ticket, '0004501')
  assert.equal(f2.numero_ticket, '0004502')

  const n1 = ventasService.crearVenta({
    clienteId,
    usuarioId,
    tipoDocumento: 'nota_entrega',
    items: [{ precioId: precio.id, cantidad: 1 }]
  })
  const n2 = ventasService.crearVenta({
    clienteId,
    usuarioId,
    tipoDocumento: 'nota_entrega',
    items: [{ precioId: precio.id, cantidad: 1 }]
  })
  assert.equal(n1.numero_ticket, 'NE-0120')
  assert.equal(n2.numero_ticket, 'NE-0121')

  const p1 = presupuestosService.crear({
    cliente_nombre: 'Taller Uno',
    tasa_bcv: 100,
    iva_porcentaje: 16,
    items: [{ cantidad: 1, descripcion: 'Pastillas de freno', precio_unitario_usd: 20 }]
  })
  const p2 = presupuestosService.crear({
    cliente_nombre: 'Taller Dos',
    tasa_bcv: 100,
    iva_porcentaje: 16,
    items: [{ cantidad: 2, descripcion: 'Correa de tiempo', precio_unitario_usd: 15 }]
  })
  assert.equal(p1.codigo, '0050')
  assert.equal(p2.codigo, '0051')

  assert.deepEqual(configuracionService.obtenerCorrelativos(), {
    factura: 4503,
    nota_entrega: 122,
    presupuesto: 52,
    factura_formato: '0004503',
    nota_entrega_formato: 'NE-0122',
    presupuesto_formato: '0052'
  })
})

test('configuracionService.guardarCorrelativos valida valores inválidos y correlativos ya usados', () => {
  const { usuarioId, clienteId, precio } = prepararVenta()

  // Rechaza <= 0, decimales, no numéricos, vacíos y sin campos
  for (const invalido of [0, -1, -50, 1.5, 10.25, 'abc', '', '   ', null, NaN]) {
    assert.throws(
      () => configuracionService.guardarCorrelativos({ factura: invalido }),
      /entero mayor o igual a 1/
    )
    assert.throws(
      () => configuracionService.guardarCorrelativos({ nota_entrega: invalido }),
      /entero mayor o igual a 1/
    )
    assert.throws(
      () => configuracionService.guardarCorrelativos({ presupuesto: invalido }),
      /entero mayor o igual a 1/
    )
  }
  assert.throws(
    () => configuracionService.guardarCorrelativos({}),
    /al menos un correlativo/
  )

  // Emitir documentos en 0004501, NE-0120 y 0050
  configuracionService.guardarCorrelativos({
    factura: 4501,
    nota_entrega: 120,
    presupuesto: 50
  })
  ventasService.crearVenta({
    clienteId,
    usuarioId,
    tipoDocumento: 'factura',
    items: [{ precioId: precio.id, cantidad: 1 }]
  })
  ventasService.crearVenta({
    clienteId,
    usuarioId,
    tipoDocumento: 'nota_entrega',
    items: [{ precioId: precio.id, cantidad: 1 }]
  })
  presupuestosService.crear({
    cliente_nombre: 'Taller Validación',
    tasa_bcv: 100,
    iva_porcentaje: 16,
    items: [{ cantidad: 1, descripcion: 'Filtro de aire', precio_unitario_usd: 12 }]
  })

  // Rechaza correlativos ya emitidos
  assert.throws(
    () => configuracionService.guardarCorrelativos({ factura: 4501 }),
    /0004501 ya fue usado/
  )
  assert.throws(
    () => configuracionService.guardarCorrelativos({ nota_entrega: 120 }),
    /NE-0120 ya fue usado/
  )
  assert.throws(
    () => configuracionService.guardarCorrelativos({ presupuesto: 50 }),
    /0050 ya fue usado/
  )
})

test('reiniciarBaseDeDatos limpia las claves de correlativo en configuracion y vuelve a 0000001 / NE-0001 / 0001', () => {
  const { usuarioId, clienteId, precio } = prepararVenta()

  configuracionService.guardarCorrelativos({
    factura: 4501,
    nota_entrega: 120,
    presupuesto: 50
  })

  ventasService.crearVenta({
    clienteId,
    usuarioId,
    tipoDocumento: 'factura',
    items: [{ precioId: precio.id, cantidad: 1 }]
  })
  ventasService.crearVenta({
    clienteId,
    usuarioId,
    tipoDocumento: 'nota_entrega',
    items: [{ precioId: precio.id, cantidad: 1 }]
  })

  const contarClavesCorrelativo = () =>
    db
      .prepare(
        `SELECT COUNT(*) AS n FROM configuracion WHERE clave IN (
          'correlativo_factura_siguiente',
          'correlativo_nota_entrega_siguiente',
          'correlativo_presupuesto_siguiente'
        )`
      )
      .get().n

  assert.equal(contarClavesCorrelativo(), 3)

  reiniciarBaseDeDatos()

  assert.equal(contarClavesCorrelativo(), 0)
  assert.deepEqual(configuracionService.obtenerCorrelativos(), {
    factura: 1,
    nota_entrega: 1,
    presupuesto: 1,
    factura_formato: '0000001',
    nota_entrega_formato: 'NE-0001',
    presupuesto_formato: '0001'
  })
  assert.equal(ventasService.obtenerSiguienteCorrelativo('factura'), '0000001')
  assert.equal(ventasService.obtenerSiguienteCorrelativo('nota_entrega'), 'NE-0001')
  assert.equal(presupuestosService.siguienteCodigo(), '0001')
})
