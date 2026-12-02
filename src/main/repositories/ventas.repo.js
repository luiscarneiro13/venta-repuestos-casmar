import { getDb } from '../db/connection.js'

const SELECT_VENTA = `
  SELECT v.id, v.numero_ticket, v.numero_control, v.reemplaza_venta_id, v.cliente_id, v.usuario_id, v.tasa_valor,
         v.tasa_bcv, v.tasa_usdt, v.metodo_pago, v.tipo_documento, v.nota_moneda, v.nota_con_iva,
         v.iva_porcentaje, v.iva_usd, v.iva_bs, v.iva_usdt,
         v.total_usd, v.total_bs, v.total_usdt, v.estado, v.creado_en, v.anulado_en, v.anulado_motivo,
         v.anulado_por_usuario_id,
         c.nombre AS cliente_nombre, c.numero_documento AS cliente_doc,
         c.tipo_documento AS cliente_tipo_doc, c.telefono AS cliente_telefono,
         c.direccion AS cliente_direccion,
         u.nombre AS usuario_nombre,
         ua.nombre AS usuario_anulacion_nombre
  FROM ventas v
  LEFT JOIN clientes c ON c.id = v.cliente_id
  JOIN usuarios u ON u.id = v.usuario_id
  LEFT JOIN usuarios ua ON ua.id = v.anulado_por_usuario_id
`

// Correlativo independiente por tipo de documento: facturas 0001…,
// notas de entrega NE-0001….
const PREFIJO_DOCUMENTO = { factura: '', nota_entrega: 'NE-' }
const DIGITOS_DOCUMENTO = { factura: 7, nota_entrega: 4 }
const formatearNumeroDocumento = (tipoDocumento, n) =>
  (PREFIJO_DOCUMENTO[tipoDocumento] ?? '') + String(n).padStart(DIGITOS_DOCUMENTO[tipoDocumento] ?? 4, '0')
const CLAVE_CORRELATIVO = {
  factura: 'correlativo_factura_siguiente',
  nota_entrega: 'correlativo_nota_entrega_siguiente'
}
const CLAVE_CONTROL = 'correlativo_control_siguiente'

export function normalizarNumeroControl(valor) {
  if (valor == null) return null
  const limpio = String(valor).trim()
  if (!limpio) return null
  const conGuion = limpio.match(/^(\d+)-(\d+)$/)
  if (conGuion) {
    const [, serie, num] = conGuion
    return `${serie.padStart(2, '0')}-${num.padStart(6, '0')}`
  }
  if (/^\d+$/.test(limpio)) {
    return `00-${limpio.padStart(6, '0')}`
  }
  return limpio
}

function incrementarNumeroControl(ctrl) {
  const texto = String(ctrl ?? '').trim()
  const match = texto.match(/^(.*?)(\d+)$/)
  if (!match) return '00-000001'
  const [, prefijo, digitos] = match
  const siguiente = String(Number(digitos) + 1).padStart(digitos.length, '0')
  return `${prefijo}${siguiente}`
}

function guardarConfig(db, clave, valor) {
  db.prepare(
    `INSERT INTO configuracion (clave, valor) VALUES (?, ?)
     ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor, actualizado_en = datetime('now', 'localtime')`
  ).run(clave, valor)
}

function resolverSiguienteControl(db) {
  let ctrl = null
  const fila = db.prepare('SELECT valor FROM configuracion WHERE clave = ?').get(CLAVE_CONTROL)
  if (fila && fila.valor !== null && String(fila.valor).trim() !== '') {
    ctrl = normalizarNumeroControl(fila.valor)
  }

  if (!ctrl) {
    const ultimo = db
      .prepare(
        "SELECT numero_control FROM ventas WHERE numero_control IS NOT NULL AND TRIM(numero_control) != '' ORDER BY id DESC LIMIT 1"
      )
      .get()
    if (ultimo) {
      ctrl = incrementarNumeroControl(ultimo.numero_control)
    } else {
      const { numero } = resolverSiguienteNumero(db, 'factura')
      ctrl = `00-${String(numero).padStart(6, '0')}`
    }
  }

  const existeStmt = db.prepare('SELECT 1 FROM ventas WHERE numero_control = ?')
  while (existeStmt.get(ctrl)) {
    ctrl = incrementarNumeroControl(ctrl)
  }

  return ctrl
}

function validarNumeroFacturaManual(db, numeroTicket) {
  const raw = String(numeroTicket ?? '').trim()
  const n = raw === '' ? NaN : Number(raw)
  if (!Number.isInteger(n) || n < 1) {
    throw new Error('El número de factura debe ser un número entero mayor o igual a 1.')
  }
  const formato = formatearNumeroDocumento('factura', n)
  if (db.prepare('SELECT 1 FROM ventas WHERE numero_ticket = ?').get(formato)) {
    throw new Error(`El número de factura ${formato} ya existe.`)
  }
  return { numero: n, formato }
}

function validarNumeroControlManual(db, numeroControl) {
  const ctrl = normalizarNumeroControl(numeroControl)
  if (!ctrl) return null
  if (db.prepare('SELECT 1 FROM ventas WHERE numero_control = ?').get(ctrl)) {
    throw new Error(`El número de control ${ctrl} ya fue usado en otra factura.`)
  }
  return ctrl
}

function resolverSiguienteNumero(db, tipoDocumento = 'factura') {
  const prefijo = PREFIJO_DOCUMENTO[tipoDocumento] ?? ''
  const clave = CLAVE_CORRELATIVO[tipoDocumento]

  let n = null
  if (clave) {
    const fila = db.prepare('SELECT valor FROM configuracion WHERE clave = ?').get(clave)
    if (fila && fila.valor !== null && String(fila.valor).trim() !== '') {
      const parsed = Number(fila.valor)
      if (Number.isInteger(parsed) && parsed >= 1) {
        n = parsed
      }
    }
  }

  if (n === null) {
    const { total } = db
      .prepare('SELECT COUNT(*) AS total FROM ventas WHERE tipo_documento = ?')
      .get(tipoDocumento)
    const filas = db
      .prepare('SELECT numero_ticket FROM ventas WHERE tipo_documento = ?')
      .all(tipoDocumento)
    let maxNum = 0
    for (const { numero_ticket } of filas) {
      if (typeof numero_ticket !== 'string') continue
      if (prefijo && !numero_ticket.startsWith(prefijo)) continue
      const sinPrefijo = prefijo ? numero_ticket.slice(prefijo.length) : numero_ticket
      if (/^\d+$/.test(sinPrefijo)) {
        const val = Number(sinPrefijo)
        if (val > maxNum) maxNum = val
      }
    }
    n = Math.max(maxNum, total) + 1
  }

  const existeStmt = db.prepare('SELECT 1 FROM ventas WHERE numero_ticket = ?')
  while (existeStmt.get(formatearNumeroDocumento(tipoDocumento, n))) {
    n++
  }

  return { numero: n, formato: formatearNumeroDocumento(tipoDocumento, n) }
}

export function siguienteCorrelativo(tipoDocumento = 'factura') {
  return resolverSiguienteNumero(getDb(), tipoDocumento).formato
}

export function siguienteCorrelativoNumero(tipoDocumento = 'factura') {
  return resolverSiguienteNumero(getDb(), tipoDocumento).numero
}

export function existeNumeroTicket(numeroTicket) {
  return Boolean(getDb().prepare('SELECT 1 FROM ventas WHERE numero_ticket = ?').get(numeroTicket))
}

export function siguienteNumeroControl() {
  return resolverSiguienteControl(getDb())
}

export function existeNumeroControl(numeroControl) {
  const ctrl = normalizarNumeroControl(numeroControl)
  if (!ctrl) return false
  return Boolean(getDb().prepare('SELECT 1 FROM ventas WHERE numero_control = ?').get(ctrl))
}

export function fechaMasAntigua() {
  const db = getDb()
  const fila = db
    .prepare(
      `SELECT MIN(fecha) AS fecha FROM (
         SELECT MIN(date(creado_en, 'localtime')) AS fecha FROM ventas
         UNION ALL
         SELECT MIN(fecha) AS fecha FROM presupuestos
       ) WHERE fecha IS NOT NULL AND TRIM(fecha) != ''`
    )
    .get()
  return fila?.fecha || null
}

export function listar() {
  return getDb().prepare(`${SELECT_VENTA} ORDER BY v.creado_en DESC, v.id DESC`).all()
}

// listarDeHoy agrega por venta la cantidad de unidades vendidas (suma de
// cantidades de todas sus líneas) para la tabla Ventas del día.
const SELECT_VENTA_CON_UNIDADES = SELECT_VENTA.replace(
  'FROM ventas v',
  `, COALESCE(tu.unidades, 0) AS cantidad_unidades
   FROM ventas v
   LEFT JOIN (
     SELECT venta_id, SUM(cantidad) AS unidades FROM venta_detalle GROUP BY venta_id
   ) tu ON tu.venta_id = v.id`
)

export function listarDeHoy() {
  return getDb()
    .prepare(
      `${SELECT_VENTA_CON_UNIDADES} WHERE date(v.creado_en, 'localtime') = date('now', 'localtime') ORDER BY v.creado_en DESC, v.id DESC`
    )
    .all()
}

// Unidades vendidas hoy (solo ventas activas).
export function totalesProductosDeHoy() {
  return getDb()
    .prepare(
      `SELECT COALESCE(SUM(vd.cantidad), 0) AS unidades
       FROM ventas v
       JOIN venta_detalle vd ON vd.venta_id = v.id
       WHERE v.estado = 'activa'
         AND date(v.creado_en, 'localtime') = date('now', 'localtime')`
    )
    .get()
}

// Unidades vendidas y monto cobrado en USD (total con IVA, el mismo que usan
// los KPIs) agrupados por día, mes o año (solo ventas activas). `periodo` controla el nivel de agrupación: 'dia' | 'mes' | 'anio'.
// `desde` y `hasta` son opcionales ('YYYY-MM-DD'). Ordenado ascendente.
export function ventasProductosAgrupadas(periodo = 'mes', desde = null, hasta = null) {
  const formato = periodo === 'dia' ? '%Y-%m-%d' : periodo === 'anio' ? '%Y' : '%Y-%m'
  let where = `v.estado = 'activa'`
  const params = []
  if (desde) {
    where += ` AND date(v.creado_en, 'localtime') >= ?`
    params.push(desde)
  }
  if (hasta) {
    where += ` AND date(v.creado_en, 'localtime') <= ?`
    params.push(hasta)
  }
  return getDb()
    .prepare(
      `SELECT strftime('${formato}', v.creado_en, 'localtime') AS fecha,
              COALESCE(SUM(u.unidades), 0) AS unidades,
              COALESCE(SUM(v.total_usd), 0) AS total_usd,
              COALESCE(SUM(v.total_bs), 0) AS total_bs
       FROM ventas v
       JOIN (SELECT venta_id, SUM(cantidad) AS unidades FROM venta_detalle GROUP BY venta_id) u ON u.venta_id = v.id
       WHERE ${where}
       GROUP BY fecha
       ORDER BY fecha`
    )
    .all(...params)
}

export function buscarPorId(id) {
  return getDb().prepare(`${SELECT_VENTA} WHERE v.id = ?`).get(id)
}

// Filtros opcionales para "Ventas totales": rango de fechas (datetimes en
// hora LOCAL, ya con el "hasta" incluyendo todo ese día).
export function listarConFiltros({ desde, hasta }) {
  const condiciones = []
  const params = []

  if (desde) {
    condiciones.push("datetime(v.creado_en, 'localtime') >= datetime(?)")
    params.push(desde)
  }
  if (hasta) {
    condiciones.push("datetime(v.creado_en, 'localtime') <= datetime(?)")
    params.push(hasta)
  }

  const where = condiciones.length ? `WHERE ${condiciones.join(' AND ')}` : ''
  return getDb()
    .prepare(`${SELECT_VENTA} ${where} ORDER BY v.creado_en DESC, v.id DESC`)
    .all(...params)
}

// `desdeLocal` es un datetime en hora LOCAL (ej. cajas.abierta_en). Como
// v.creado_en se guarda en UTC, se convierte a local antes de comparar.
export function listarActivasDesde(desdeLocal) {
  return getDb()
    .prepare(
      `${SELECT_VENTA}
       WHERE v.estado = 'activa' AND datetime(v.creado_en, 'localtime') >= datetime(?)
       ORDER BY v.creado_en DESC, v.id DESC`
    )
    .all(desdeLocal)
}

// `fecha` es una fecha en formato 'YYYY-MM-DD' (en hora local). Devuelve
// todas las ventas activas de ese día (desde 00:00 hasta 23:59:59).
export function listarActivasPorFecha(fecha) {
  return getDb()
    .prepare(
      `${SELECT_VENTA}
       WHERE v.estado = 'activa'
         AND date(v.creado_en, 'localtime') = date(?)
       ORDER BY v.creado_en DESC, v.id DESC`
    )
    .all(fecha)
}

export function detalleDeVenta(ventaId) {
  return getDb()
    .prepare(
      `SELECT vd.id, vd.precio_id, vd.cantidad, vd.precio_unitario_usd, vd.precio_unitario_bs,
              vd.precio_unitario_usdt, vd.subtotal_usd, vd.subtotal_bs, vd.subtotal_usdt,
              vd.margen_utilidad, p.producto_id,
              COALESCE(vd.producto_nombre, pr.nombre) AS producto_nombre,
              COALESCE(vd.tipo_precio_nombre, tp.nombre) AS tipo_precio_nombre,
              pr.codigo AS producto_codigo
       FROM venta_detalle vd
       JOIN precios p ON p.id = vd.precio_id
       JOIN productos pr ON pr.id = p.producto_id
       JOIN tipos_precio tp ON tp.id = p.tipo_precio_id
       WHERE vd.venta_id = ?
       ORDER BY vd.id`
    )
    .all(ventaId)
}

export function asignarNumeroControl(id, numeroControl) {
  const db = getDb()
  const venta = buscarPorId(id)
  if (!venta) throw new Error('Venta no encontrada')
  if (venta.tipo_documento !== 'factura') {
    throw new Error('Solo las facturas llevan número de control')
  }
  const ctrl = validarNumeroControlManual(db, numeroControl)
  if (!ctrl) throw new Error('Indica un número de control válido')
  db.prepare('UPDATE ventas SET numero_control = ? WHERE id = ?').run(ctrl, id)
  return buscarPorId(id)
}

export function anular(id, { motivo, usuarioId }) {
  getDb()
    .prepare(
      `UPDATE ventas SET estado = 'anulada', anulado_en = datetime('now'), anulado_motivo = ?, anulado_por_usuario_id = ? WHERE id = ?`
    )
    .run(motivo, usuarioId, id)
  return buscarPorId(id)
}

// `tasaBcv` y `tasaUsdt` son la tasa vigente al momento de la venta;
// `tasaValor` recibe la BCV para que reportes y lectores viejos sigan
// funcionando igual.
function ticketDesdeControl(db, ctrlFinal) {
  const m = String(ctrlFinal || '').match(/(\d+)$/)
  if (m) {
    const n = Number(m[1])
    if (Number.isInteger(n) && n >= 1) {
      const fmt = formatearNumeroDocumento('factura', n)
      const existeFmt = Boolean(db.prepare('SELECT 1 FROM ventas WHERE numero_ticket = ?').get(fmt))
      if (!existeFmt) return { numero: n, formato: fmt }
    }
  }
  return resolverSiguienteNumero(db, 'factura')
}

export function crear({ clienteId, usuarioId, tasaBcv, tasaUsdt, metodoPago, tipoDocumento = 'factura', notaMoneda = null, notaConIva = null, ivaPorcentaje, ivaUsd, ivaBs, ivaUsdt, totalUsd, totalBs, totalUsdt, items, numeroTicket = null, numeroControl = null, reemplazaVentaId = null }) {
  const db = getDb()

  const crearEnTransaccion = db.transaction(() => {
    const tieneControlManual = tipoDocumento === 'factura' && numeroControl != null && String(numeroControl).trim() !== ''
    const ctrlFinal =
      tipoDocumento === 'factura'
        ? tieneControlManual
          ? validarNumeroControlManual(db, numeroControl)
          : resolverSiguienteControl(db)
        : null

    const tieneTicketManual = tipoDocumento === 'factura' && numeroTicket != null && String(numeroTicket).trim() !== ''
    const { numero, formato: ticketFinal } = tieneTicketManual
      ? validarNumeroFacturaManual(db, numeroTicket)
      : tieneControlManual
        ? ticketDesdeControl(db, ctrlFinal)
        : resolverSiguienteNumero(db, tipoDocumento)

    const info = db
      .prepare(
        `INSERT INTO ventas
           (numero_ticket, numero_control, reemplaza_venta_id, cliente_id, usuario_id, tasa_valor, tasa_bcv, tasa_usdt, metodo_pago, tipo_documento,
            nota_moneda, nota_con_iva, iva_porcentaje, iva_usd, iva_bs, iva_usdt,
            total_usd, total_bs, total_usdt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(ticketFinal, ctrlFinal, reemplazaVentaId, clienteId, usuarioId, tasaBcv, tasaBcv, tasaUsdt, metodoPago, tipoDocumento, notaMoneda, notaConIva, ivaPorcentaje, ivaUsd, ivaBs, ivaUsdt, totalUsd, totalBs, totalUsdt)

    const ventaId = info.lastInsertRowid
    const insertarDetalle = db.prepare(
      `INSERT INTO venta_detalle
         (venta_id, precio_id, cantidad, precio_unitario_usd, precio_unitario_bs, precio_unitario_usdt,
          subtotal_usd, subtotal_bs, subtotal_usdt, margen_utilidad,
          producto_nombre, tipo_precio_nombre)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    for (const item of items) {
      insertarDetalle.run(
        ventaId,
        item.precioId,
        item.cantidad,
        item.precioUnitarioUsd,
        item.precioUnitarioBs,
        item.precioUnitarioUsdt,
        item.subtotalUsd,
        item.subtotalBs,
        item.subtotalUsdt,
        item.margenUtilidad,
        item.productoNombre,
        item.tipoPrecioNombre
      )
    }

    const clave = CLAVE_CORRELATIVO[tipoDocumento]
    if (clave) {
      guardarConfig(db, clave, String(numero + 1))
    }
    if (ctrlFinal) {
      guardarConfig(db, CLAVE_CONTROL, incrementarNumeroControl(ctrlFinal))
    }

    return ventaId
  })

  const ventaId = crearEnTransaccion()
  return buscarPorId(ventaId)
}

export function reemitir({
  ventaOriginal,
  itemsOriginales,
  nuevoNumeroTicket = null,
  nuevoNumeroControl = null,
  motivo = '',
  usuarioAnulacionId = null
}) {
  const db = getDb()

  const reemitirEnTransaccion = db.transaction(() => {
    const tieneControl = nuevoNumeroControl != null && String(nuevoNumeroControl).trim() !== ''
    const ctrlFinal = tieneControl ? validarNumeroControlManual(db, nuevoNumeroControl) : resolverSiguienteControl(db)
    const tieneTicketManual = nuevoNumeroTicket != null && String(nuevoNumeroTicket).trim() !== ''
    const { numero, formato } = tieneTicketManual
      ? validarNumeroFacturaManual(db, nuevoNumeroTicket)
      : ticketDesdeControl(db, ctrlFinal)
    const motivoFinal = String(motivo || '').trim() || `Hoja dañada — reemitida en factura ${formato}`

    db.prepare(
      `UPDATE ventas
       SET estado = 'anulada',
           anulado_en = datetime('now'),
           anulado_motivo = ?,
           anulado_por_usuario_id = ?
       WHERE id = ?`
    ).run(motivoFinal, usuarioAnulacionId, ventaOriginal.id)

    const info = db
      .prepare(
        `INSERT INTO ventas
           (numero_ticket, numero_control, reemplaza_venta_id, cliente_id, usuario_id, tasa_valor, tasa_bcv, tasa_usdt,
            metodo_pago, tipo_documento, nota_moneda, nota_con_iva, iva_porcentaje, iva_usd, iva_bs, iva_usdt,
            total_usd, total_bs, total_usdt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        formato,
        ctrlFinal,
        ventaOriginal.id,
        ventaOriginal.cliente_id,
        ventaOriginal.usuario_id,
        ventaOriginal.tasa_valor,
        ventaOriginal.tasa_bcv,
        ventaOriginal.tasa_usdt,
        ventaOriginal.metodo_pago,
        ventaOriginal.tipo_documento,
        ventaOriginal.nota_moneda,
        ventaOriginal.nota_con_iva,
        ventaOriginal.iva_porcentaje,
        ventaOriginal.iva_usd,
        ventaOriginal.iva_bs,
        ventaOriginal.iva_usdt,
        ventaOriginal.total_usd,
        ventaOriginal.total_bs,
        ventaOriginal.total_usdt
      )

    const nuevaVentaId = info.lastInsertRowid
    const insertarDetalle = db.prepare(
      `INSERT INTO venta_detalle
         (venta_id, precio_id, cantidad, precio_unitario_usd, precio_unitario_bs, precio_unitario_usdt,
          subtotal_usd, subtotal_bs, subtotal_usdt, margen_utilidad,
          producto_nombre, tipo_precio_nombre)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    for (const item of itemsOriginales) {
      insertarDetalle.run(
        nuevaVentaId,
        item.precio_id,
        item.cantidad,
        item.precio_unitario_usd,
        item.precio_unitario_bs,
        item.precio_unitario_usdt,
        item.subtotal_usd,
        item.subtotal_bs,
        item.subtotal_usdt,
        item.margen_utilidad,
        item.producto_nombre,
        item.tipo_precio_nombre
      )
    }

    guardarConfig(db, CLAVE_CORRELATIVO.factura, String(numero + 1))
    if (ctrlFinal) {
      guardarConfig(db, CLAVE_CONTROL, incrementarNumeroControl(ctrlFinal))
    }

    return nuevaVentaId
  })

  const nuevaVentaId = reemitirEnTransaccion()
  return buscarPorId(nuevaVentaId)
}

export function eliminarDefinitiva(id, usuarioId = null) {
  const db = getDb()

  const eliminarEnTransaccion = db.transaction(() => {
    const venta = buscarPorId(id)
    if (!venta) {
      throw new Error('Venta no encontrada')
    }
    if (venta.tipo_documento !== 'factura') {
      throw new Error('Solo se pueden eliminar facturas desde esta opción')
    }

    const movimientos =
      venta.estado === 'anulada'
        ? db
            .prepare(
              `SELECT id, producto_id, tipo, cantidad
               FROM inventario_movimientos
               WHERE venta_id = ?
                  OR (venta_id IS NULL AND tipo = 'entrada' AND motivo = ?)
               ORDER BY id DESC`
            )
            .all(id, `Anulación ${venta.numero_ticket}`)
        : db
            .prepare(
              `SELECT id, producto_id, tipo, cantidad
               FROM inventario_movimientos
               WHERE venta_id = ?
               ORDER BY id DESC`
            )
            .all(id)

    if (movimientos.length > 0) {
      const desplazarSaldo = db.prepare(
        'UPDATE inventario_movimientos SET saldo = saldo + ? WHERE producto_id = ? AND id > ?'
      )
      const borrarMovimiento = db.prepare('DELETE FROM inventario_movimientos WHERE id = ?')

      for (const mov of movimientos) {
        const delta = mov.tipo === 'salida' ? mov.cantidad : -mov.cantidad
        desplazarSaldo.run(delta, mov.producto_id, mov.id)
        borrarMovimiento.run(mov.id)
      }
    } else if (venta.estado === 'activa') {
      // Caso borde: factura activa que fue reemisión (sin salida propia por venta_id).
      const detalles = db
        .prepare(
          `SELECT vd.cantidad, p.producto_id
           FROM venta_detalle vd
           JOIN precios p ON p.id = vd.precio_id
           WHERE vd.venta_id = ?
           ORDER BY vd.id`
        )
        .all(id)

      const saldoActualStmt = db.prepare(
        'SELECT saldo FROM inventario_movimientos WHERE producto_id = ? ORDER BY creado_en DESC, id DESC LIMIT 1'
      )
      const insertarEntrada = db.prepare(
        `INSERT INTO inventario_movimientos (producto_id, tipo, cantidad, saldo, motivo, usuario_id)
         VALUES (?, 'entrada', ?, ?, ?, ?)`
      )
      const actorId = usuarioId ?? venta.usuario_id

      for (const det of detalles) {
        const filaSaldo = saldoActualStmt.get(det.producto_id)
        const nuevoSaldo = (filaSaldo ? filaSaldo.saldo : 0) + det.cantidad
        insertarEntrada.run(
          det.producto_id,
          det.cantidad,
          nuevoSaldo,
          `Devolución eliminación factura ${venta.numero_ticket}`,
          actorId
        )
      }
    }

    db.prepare('UPDATE ventas SET reemplaza_venta_id = NULL WHERE reemplaza_venta_id = ?').run(id)
    db.prepare('DELETE FROM venta_detalle WHERE venta_id = ?').run(id)
    db.prepare('DELETE FROM ventas WHERE id = ?').run(id)

    return { id, numero_ticket: venta.numero_ticket }
  })

  return eliminarEnTransaccion()
}
