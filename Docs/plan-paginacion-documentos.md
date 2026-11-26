# Plan de Implementación: Paginación Multipágina en Facturas, Notas de Entrega y Presupuestos

> **Objetivo para el agente ejecutor (Hydrogen):**
> Implementar la paginación en hoja carta (`Letter`, `215.9mm × 279.4mm`) para **Facturas**, **Notas de Entrega** y **Presupuestos**, basada exactamente en el diseño aprobado en `ejemplo-nota-entrega.html`:
> 1. Cuando un documento tenga muchos productos, dividir los ítems en bloques de páginas (`<section class="hoja">`).
> 2. **Cada página** debe llevar su **encabezado completo** arriba y su **footer fijo** abajo (`margin-top: auto`) con las firmas/recepción correspondientes y el identificador **`Página X de Y`**.
> 3. Mostrar el **código del producto sin corchetes** (`<strong>COD</strong> Nombre` en lugar de `[COD] Nombre`).
> 4. Persistir la columna `moneda` (`'usd'` | `'bs'`) en la tabla `presupuestos` para que al imprimir o descargar PDF respete la moneda elegida.
> 5. Mantener el 100% de compatibilidad con los tests existentes en `tests/documento-venta.test.mjs` y `tests/nota-entrega.test.mjs`.

---

## Paso 1: Persistir `moneda` en Presupuestos (BD, Repo y Servicio)

1. **Crear migración `src/main/db/migrations/030_presupuesto_moneda.sql`:**
   ```sql
   ALTER TABLE presupuestos ADD COLUMN moneda TEXT NOT NULL DEFAULT 'usd';
   ```
2. **Actualizar `src/main/repositories/presupuestos.repo.js`:**
   - En `crear(datos, items)`, incluir la columna `moneda` y `@moneda` en el `INSERT INTO presupuestos`.
3. **Actualizar `src/main/services/presupuestos.service.js`:**
   - En `crear(payload = {})`, pasar `moneda: payload.moneda === 'bs' ? 'bs' : 'usd'` a `presupuestosRepo.crear(...)`.

---

## Paso 2: Paginación Multipágina en Facturas y Notas de Entrega (`src/main/printer/documento.printer.js`)

1. **Constante de filas por página:**
   - Definir `const FILAS_POR_PAGINA_VENTA = 17`.
   - Partir `items` en páginas de 17 filas (`paginas`). Si `items` está vacío, usar `[[]]`.
2. **Código de producto sin corchetes:**
   - Cambiar `<strong>[${esc(item.producto_codigo)}]</strong> ` por `<strong>${esc(item.producto_codigo)}</strong> `.
3. **Renderizado por página (`<section class="hoja">`):**
   - Para cada página (`numPag = idx + 1`, `totalPag = paginas.length`, `esUltima = numPag === totalPag`):
     - **Encabezado repetido:** `.cabecera` (`bloqueNegocio(negocio)` + `.doc-box`) y `.meta`.
     - **Cuerpo (`.cuerpo-items` con `flex: 1`):**
       - `<table class="items">` con las filas del grupo.
       - Si `esUltima`: `<div class="totales">${filasTotales}</div>` y `${filaTasas}`.
     - **Footer fijo (`<footer class="pie-hoja">` con `margin-top: auto`):**
       - `${pie}` (`.recibo` sin `position: fixed` en Nota de entrega; `.firmas` en Factura COPIA; `.gracias` en Factura ORIGINAL).
       - `<div class="paginacion">Página ${numPag} de ${totalPag}</div>`.
4. **CSS en `documento.printer.js`:**
   - Usar `body.doc-paginado { padding: 0 }` (manteniendo `padding: 16mm 18mm` para reporte Z y página de prueba).
   - `.hoja { width: 215.9mm; height: 279.4mm; padding: 14mm 16mm 12mm 16mm; display: flex; flex-direction: column; page-break-after: always; break-after: page; }` y `.hoja:last-child { page-break-after: auto; break-after: auto; }`.
   - Quitar `position: fixed` de `.recibo` y usar `.pie-hoja { margin-top: auto; padding-top: 6mm; border-top: 1px solid #bbb }`.
   - Mantener la clase `pagina-nota` en `body` cuando `esNota === true` (`esNota ? 'pagina-nota doc-paginado' : 'doc-paginado'`) para que el test existente `assert.ok(html.includes('pagina-nota'))` siga pasando.

---

## Paso 3: Paginación Multipágina en Presupuestos (`src/main/printer/presupuesto.printer.js`)

1. **Dividir en páginas de 13 filas (`const FILAS_POR_PAGINA = 13`):**
   - Partir `items` en grupos de 13.
   - Rellenar el último grupo con `null` hasta completar 13 filas para que todas las páginas tengan la misma altura.
2. **Código de producto sin corchetes:**
   - Cambiar `<strong>[${esc(it.producto_codigo)}]</strong> ` por `<strong>${esc(it.producto_codigo)}</strong> `.
3. **Renderizar cada página dentro de `<section class="hoja">` (`height: 279.4mm; display: flex; flex-direction: column;`):**
   - Repetir en cada página el encabezado (Logo + `PRESUPUESTO`, tabla de `TRUCKS ALCA, C.A.` / `Numero de Orden`, y `DATOS DEL CLIENTE`).
   - Renderizar la tabla con las 13 filas de esa página; en la última página (`esUltima`) mostrar los montos de `I.V.A` y `Total $ / Bs. (Base + IVA)` (en páginas previas mostrar `Continúa…` en las celdas de total).
   - En el footer de cada página (`margin-top: auto`), colocar la tabla de firmas (`POR TRUCKS ALCA, C.A.` / `CLIENTE`) y debajo `<div class="paginacion">Página ${numPag} de ${totalPag}</div>`.

---

## Paso 4: Verificación

Ejecutar:
```bash
node --test tests/documento-venta.test.mjs && npm run build
```
