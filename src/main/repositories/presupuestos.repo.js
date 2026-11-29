import { getDb } from '../db/connection.js'

const CLAVE_CORRELATIVO_PRESUPUESTO = 'correlativo_presupuesto_siguiente'

function resolverSiguienteCodigo(db) {
  let n = null
  const fila = db
    .prepare('SELECT valor FROM configuracion WHERE clave = ?')
    .get(CLAVE_CORRELATIVO_PRESUPUESTO)
  if (fila && fila.valor !== null && String(fila.valor).trim() !== '') {
    const parsed = Number(fila.valor)
    if (Number.isInteger(parsed) && parsed >= 1) {
      n = parsed
    }
  }

  if (n === null) {
    const row = db.prepare('SELECT MAX(CAST(codigo AS INTEGER)) AS max_cod FROM presupuestos').get()
    n = (row?.max_cod || 0) + 1
  }

  const existeStmt = db.prepare('SELECT 1 FROM presupuestos WHERE codigo = ?')
  while (existeStmt.get(String(n).padStart(4, '0'))) {
    n++
  }

  return { numero: n, formato: String(n).padStart(4, '0') }
}

export const presupuestosRepo = {
  siguienteCodigo() {
    return resolverSiguienteCodigo(getDb()).formato
  },

  siguienteCodigoNumero() {
    return resolverSiguienteCodigo(getDb()).numero
  },

  existeCodigo(codigo) {
    return Boolean(getDb().prepare('SELECT 1 FROM presupuestos WHERE codigo = ?').get(codigo))
  },

  listar(filtros = {}) {
    const db = getDb()
    const where = []
    const params = {}

    if (filtros.codigo) {
      where.push('p.codigo LIKE @codigo')
      params.codigo = `%${filtros.codigo.trim()}%`
    }
    if (filtros.cliente) {
      where.push('(p.cliente_nombre LIKE @cliente OR p.cliente_documento LIKE @cliente)')
      params.cliente = `%${filtros.cliente.trim()}%`
    }
    if (filtros.desde) {
      where.push('p.fecha >= @desde')
      params.desde = filtros.desde
    }
    if (filtros.hasta) {
      where.push('p.fecha <= @hasta')
      params.hasta = filtros.hasta
    }
    if (filtros.estatus) {
      where.push('p.estatus = @estatus')
      params.estatus = filtros.estatus
    }

    const sql = `
      SELECT p.*, u.nombre AS usuario_nombre
      FROM presupuestos p
      LEFT JOIN usuarios u ON u.id = p.usuario_id
      ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
      ORDER BY p.id DESC
    `
    return db.prepare(sql).all(params)
  },

  buscarPorId(id) {
    const db = getDb()
    const cabecera = db
      .prepare(
        `SELECT p.*, u.nombre AS usuario_nombre
         FROM presupuestos p
         LEFT JOIN usuarios u ON u.id = p.usuario_id
         WHERE p.id = ?`
      )
      .get(id)
    if (!cabecera) return null
    const items = db
      .prepare(
        `SELECT d.*, pr.codigo AS producto_codigo
         FROM presupuesto_detalle d
         LEFT JOIN productos pr ON pr.id = d.producto_id
         WHERE d.presupuesto_id = ?
         ORDER BY d.id ASC`
      )
      .all(id)
    return { ...cabecera, items }
  },

  crear(datos, items) {
    const db = getDb()
    const tx = db.transaction(() => {
      let codigo = datos.codigo
      let numeroAsignado = null
      if (!codigo) {
        const siguiente = resolverSiguienteCodigo(db)
        codigo = siguiente.formato
        numeroAsignado = siguiente.numero
      }
      const res = db
        .prepare(
          `INSERT INTO presupuestos (
            codigo, cliente_id, cliente_nombre, cliente_documento, cliente_direccion, cliente_telefono,
            usuario_id, tipo_compra, moneda, fecha, tasa_bcv, iva_porcentaje,
            subtotal_usd, iva_usd, total_usd, subtotal_bs, iva_bs, total_bs,
            observaciones, solicitado_por, aprobado_por, estatus
          ) VALUES (
            @codigo, @cliente_id, @cliente_nombre, @cliente_documento, @cliente_direccion, @cliente_telefono,
            @usuario_id, @tipo_compra, @moneda, @fecha, @tasa_bcv, @iva_porcentaje,
            @subtotal_usd, @iva_usd, @total_usd, @subtotal_bs, @iva_bs, @total_bs,
            @observaciones, @solicitado_por, @aprobado_por, @estatus
          )`
        )
        .run({ ...datos, codigo })

      const presupuestoId = res.lastInsertRowid
      const stmtItem = db.prepare(
        `INSERT INTO presupuesto_detalle (
          presupuesto_id, producto_id, cantidad, unidad, descripcion, marca,
          precio_unitario_usd, subtotal_usd, precio_unitario_bs, subtotal_bs
        ) VALUES (
          @presupuesto_id, @producto_id, @cantidad, @unidad, @descripcion, @marca,
          @precio_unitario_usd, @subtotal_usd, @precio_unitario_bs, @subtotal_bs
        )`
      )
      for (const it of items) {
        stmtItem.run({ ...it, presupuesto_id: presupuestoId })
      }

      if (numeroAsignado !== null) {
        db.prepare(
          `INSERT INTO configuracion (clave, valor) VALUES (?, ?)
           ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor, actualizado_en = datetime('now', 'localtime')`
        ).run(CLAVE_CORRELATIVO_PRESUPUESTO, String(numeroAsignado + 1))
      }

      return presupuestoId
    })
    const id = tx()
    return this.buscarPorId(id)
  },

  actualizarEstatus(id, estatus) {
    const db = getDb()
    db.prepare('UPDATE presupuestos SET estatus = ? WHERE id = ?').run(estatus, id)
    return this.buscarPorId(id)
  }
}
