// Opciones configurables de Presupuesto:
// - Moneda: USD ('usd') o Bolívares ('bs')
// - IVA: Con IVA (16%) o Sin IVA (0%)
// Verifica persistencia en BD (presupuestosService.crear / buscarPorId) y
// renderizado HTML (htmlPresupuesto).
import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { nuevaBaseEnMemoria } from './helpers/db.mjs'
import { presupuestosService } from '../src/main/services/presupuestos.service.js'
import { htmlPresupuesto } from '../src/main/printer/presupuesto.printer.js'

const fmtNum = (n) =>
  Number(n || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

const r2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100

let db = null
afterEach(() => {
  db?.close()
  db = null
})

function payloadBase(overrides = {}) {
  return {
    cliente_nombre: 'Transporte Los Llanos C.A.',
    cliente_documento: 'J-40123456-7',
    cliente_direccion: 'Av. Intercomunal, El Tigre',
    cliente_telefono: '0414-5550000',
    tipo_compra: 'contado',
    fecha: '2026-11-27',
    tasa_bcv: 50,
    observaciones: 'Validez 5 días',
    items: [
      {
        cantidad: 2,
        unidad: 'UND',
        descripcion: 'Filtro de aceite motor',
        marca: 'Fleetguard',
        precio_unitario_usd: 25
      },
      {
        cantidad: 1,
        unidad: 'JGO',
        descripcion: 'Pastillas de freno',
        marca: 'Bendix',
        precio_unitario_usd: 50
      }
    ],
    ...overrides
  }
}

test('presupuesto en USD Con IVA (16%): guarda totales con IVA y renderiza etiquetas en $ con desglose', () => {
  db = nuevaBaseEnMemoria()

  const p = presupuestosService.crear(payloadBase({ moneda: 'usd', iva_porcentaje: 16 }))

  assert.equal(p.moneda, 'usd')
  assert.equal(p.iva_porcentaje, 16)
  assert.equal(p.subtotal_usd, 100)
  assert.ok(p.iva_usd > 0)
  assert.equal(p.iva_usd, 16)
  assert.equal(p.total_usd, r2(p.subtotal_usd + p.iva_usd))
  assert.equal(p.total_usd, 116)

  // Persistencia al releer desde BD
  const guardado = presupuestosService.buscarPorId(p.id)
  assert.equal(guardado.moneda, 'usd')
  assert.equal(guardado.iva_porcentaje, 16)

  const html = htmlPresupuesto(guardado)
  assert.ok(html.includes('P.U. ($)'), 'Debe mostrar encabezado P.U. ($)')
  assert.ok(html.includes('Total ($)'), 'Debe mostrar encabezado Total ($)')
  assert.ok(html.includes('I.V.A 16%'), 'Debe mostrar línea de I.V.A 16%')
  assert.ok(html.includes('Total $ (Base + IVA)'), 'Debe mostrar etiqueta Total $ (Base + IVA)')
  assert.ok(html.includes(fmtNum(p.iva_usd)), 'Debe mostrar el monto de IVA en USD')
  assert.ok(html.includes(fmtNum(p.total_usd)), 'Debe mostrar el total en USD')
  assert.ok(!html.includes('(Sin IVA)'), 'No debe mostrar etiqueta (Sin IVA)')
  assert.ok(!html.includes('P.U. (Bs.)'), 'No debe mostrar encabezado P.U. (Bs.)')
})

test('presupuesto en USD Sin IVA (0%): guarda iva_usd = 0, total = subtotal y omite fila de IVA en HTML', () => {
  db = nuevaBaseEnMemoria()

  const p = presupuestosService.crear(payloadBase({ moneda: 'usd', iva_porcentaje: 0 }))

  assert.equal(p.moneda, 'usd')
  assert.equal(p.iva_porcentaje, 0)
  assert.equal(p.subtotal_usd, 100)
  assert.equal(p.iva_usd, 0)
  assert.equal(p.total_usd, p.subtotal_usd)

  const html = htmlPresupuesto(p)
  assert.ok(html.includes('P.U. ($)'), 'Debe mostrar encabezado P.U. ($)')
  assert.ok(html.includes('Total ($)'), 'Debe mostrar encabezado Total ($)')
  assert.ok(html.includes('Total $ (Sin IVA)'), 'Debe mostrar Total $ (Sin IVA)')
  assert.ok(html.includes(fmtNum(p.total_usd)), 'Debe mostrar el total sin IVA en USD')
  assert.ok(!html.includes('I.V.A 0%'), 'No debe contener I.V.A 0%')
  assert.ok(!html.includes('(Base + IVA)'), 'No debe contener (Base + IVA)')
})

test('presupuesto en Bs Con IVA (16%): calcula y renderiza montos en Bs con desglose de IVA', () => {
  db = nuevaBaseEnMemoria()

  const p = presupuestosService.crear(payloadBase({ moneda: 'bs', iva_porcentaje: 16 }))

  assert.equal(p.moneda, 'bs')
  assert.equal(p.iva_porcentaje, 16)
  // Subtotal USD = 100 × tasa 50 = 5000 Bs; IVA 16% = 800 Bs; Total = 5800 Bs
  assert.equal(p.subtotal_bs, 5000)
  assert.ok(p.iva_bs > 0)
  assert.equal(p.iva_bs, 800)
  assert.equal(p.total_bs, r2(p.subtotal_bs + p.iva_bs))
  assert.equal(p.total_bs, 5800)

  const html = htmlPresupuesto(p)
  assert.ok(html.includes('P.U. (Bs.)'), 'Debe mostrar encabezado P.U. (Bs.)')
  assert.ok(html.includes('Total (Bs.)'), 'Debe mostrar encabezado Total (Bs.)')
  assert.ok(html.includes('I.V.A 16%'), 'Debe mostrar línea de I.V.A 16%')
  assert.ok(html.includes('Total Bs. (Base + IVA)'), 'Debe mostrar Total Bs. (Base + IVA)')
  // Verifica que se imprimen los montos convertidos a Bs (P.U. 25×50=1250, subtotal 2500, IVA 800, Total 5800)
  assert.ok(html.includes(fmtNum(1250)), 'Debe mostrar P.U. en Bs')
  assert.ok(html.includes(fmtNum(2500)), 'Debe mostrar subtotal de ítem en Bs')
  assert.ok(html.includes(fmtNum(p.iva_bs)), 'Debe mostrar monto de IVA en Bs')
  assert.ok(html.includes(fmtNum(p.total_bs)), 'Debe mostrar total en Bs')
  assert.ok(!html.includes('(Sin IVA)'), 'No debe mostrar (Sin IVA)')
  assert.ok(!html.includes('P.U. ($)'), 'No debe mostrar P.U. ($)')
  assert.ok(!html.includes('Total ($)'), 'No debe mostrar Total ($)')
})

test('presupuesto en Bs Sin IVA (0%): guarda iva_bs = 0, total = subtotal y renderiza en Bs sin fila de IVA', () => {
  db = nuevaBaseEnMemoria()

  const p = presupuestosService.crear(payloadBase({ moneda: 'bs', iva_porcentaje: 0 }))

  assert.equal(p.moneda, 'bs')
  assert.equal(p.iva_porcentaje, 0)
  assert.equal(p.subtotal_bs, 5000)
  assert.equal(p.iva_bs, 0)
  assert.equal(p.total_bs, p.subtotal_bs)

  const html = htmlPresupuesto(p)
  assert.ok(html.includes('P.U. (Bs.)'), 'Debe mostrar encabezado P.U. (Bs.)')
  assert.ok(html.includes('Total (Bs.)'), 'Debe mostrar encabezado Total (Bs.)')
  assert.ok(html.includes('Total Bs. (Sin IVA)'), 'Debe mostrar Total Bs. (Sin IVA)')
  assert.ok(html.includes(fmtNum(1250)), 'Debe mostrar P.U. en Bs')
  assert.ok(html.includes(fmtNum(p.total_bs)), 'Debe mostrar total sin IVA en Bs')
  assert.ok(!html.includes('I.V.A 0%'), 'No debe contener I.V.A 0%')
  assert.ok(!html.includes('(Base + IVA)'), 'No debe contener (Base + IVA)')
  assert.ok(!html.includes('P.U. ($)'), 'No debe mostrar P.U. ($)')
  assert.ok(!html.includes('Total ($)'), 'No debe mostrar Total ($)')
})

test('presupuesto sin especificar moneda ni iva_porcentaje usa defaults usd y 16%', () => {
  db = nuevaBaseEnMemoria()

  const p = presupuestosService.crear(payloadBase())

  assert.equal(p.moneda, 'usd')
  assert.equal(p.iva_porcentaje, 16)
  assert.equal(p.iva_usd, 16)
  assert.equal(p.total_usd, 116)
})

test('presupuesto: no imprime filas vacías fantasma con cantidades/0,00 y pagina a 20 productos por hoja', () => {
  db = nuevaBaseEnMemoria()

  const pCorto = presupuestosService.crear(payloadBase({ moneda: 'usd', iva_porcentaje: 16 }))
  const htmlCorto = htmlPresupuesto(pCorto)
  assert.ok(!htmlCorto.includes('<td class="r">0,00</td>'), 'no debe rellenar filas vacías con 0,00')
  assert.ok(!htmlCorto.includes('<td class="c">3</td>'), 'no debe insertar números de fila fantasma en Cant.')

  const items20 = Array.from({ length: 20 }, (_, i) => ({
    cantidad: 1,
    unidad: 'UND',
    descripcion: `Repuesto ${i + 1}`,
    marca: 'Generica',
    precio_unitario_usd: 10
  }))
  const p20 = presupuestosService.crear(payloadBase({ items: items20 }))
  const html20 = htmlPresupuesto(p20)
  assert.equal((html20.match(/<section class="hoja">/g) || []).length, 1, '20 ítems entran en 1 hoja')
  assert.ok(html20.includes('Página 1 de 1'))

  const items25 = Array.from({ length: 25 }, (_, i) => ({
    cantidad: 1,
    unidad: 'UND',
    descripcion: `Repuesto ${i + 1}`,
    marca: 'Generica',
    precio_unitario_usd: 10
  }))
  const p25 = presupuestosService.crear(payloadBase({ items: items25 }))
  const html25 = htmlPresupuesto(p25)
  assert.equal((html25.match(/<section class="hoja">/g) || []).length, 2, '25 ítems generan 2 hojas (20 + 5)')
  assert.ok(html25.includes('Página 1 de 2'))
  assert.ok(html25.includes('Página 2 de 2'))
})
