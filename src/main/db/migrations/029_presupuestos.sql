CREATE TABLE IF NOT EXISTS presupuestos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  codigo TEXT NOT NULL UNIQUE,
  cliente_id INTEGER REFERENCES clientes(id),
  cliente_nombre TEXT NOT NULL,
  cliente_documento TEXT,
  cliente_direccion TEXT,
  cliente_telefono TEXT,
  usuario_id INTEGER REFERENCES usuarios(id),
  tipo_compra TEXT NOT NULL DEFAULT 'contado',
  fecha TEXT NOT NULL,
  tasa_bcv REAL NOT NULL DEFAULT 0,
  iva_porcentaje REAL NOT NULL DEFAULT 16,
  subtotal_usd REAL NOT NULL DEFAULT 0,
  iva_usd REAL NOT NULL DEFAULT 0,
  total_usd REAL NOT NULL DEFAULT 0,
  subtotal_bs REAL NOT NULL DEFAULT 0,
  iva_bs REAL NOT NULL DEFAULT 0,
  total_bs REAL NOT NULL DEFAULT 0,
  observaciones TEXT,
  solicitado_por TEXT,
  aprobado_por TEXT,
  estatus TEXT NOT NULL DEFAULT 'pendiente',
  creado_en TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS presupuesto_detalle (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  presupuesto_id INTEGER NOT NULL REFERENCES presupuestos(id) ON DELETE CASCADE,
  producto_id INTEGER REFERENCES productos(id),
  cantidad REAL NOT NULL,
  unidad TEXT,
  descripcion TEXT NOT NULL,
  marca TEXT,
  precio_unitario_usd REAL NOT NULL,
  subtotal_usd REAL NOT NULL,
  precio_unitario_bs REAL NOT NULL,
  subtotal_bs REAL NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_presupuestos_fecha ON presupuestos(fecha);
CREATE INDEX IF NOT EXISTS idx_presupuestos_estatus ON presupuestos(estatus);
