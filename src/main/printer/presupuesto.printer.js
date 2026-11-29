import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app, BrowserWindow, dialog } from '../electron-safe.js'

const fmtNum = (n) =>
  Number(n || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')

function obtenerLogoDataUri() {
  const candidatos = [
    join(process.cwd(), 'logo.png'),
    app?.getAppPath ? join(app.getAppPath(), 'logo.png') : '',
    join(process.cwd(), 'resources', 'logo.png')
  ].filter(Boolean)

  for (const ruta of candidatos) {
    if (existsSync(ruta)) {
      const b64 = readFileSync(ruta).toString('base64')
      return `data:image/png;base64,${b64}`
    }
  }
  return ''
}

export function htmlPresupuesto(p) {
  const [anio = '', mes = '', dia = ''] = String(p.fecha || '').split('-')
  const items = Array.isArray(p.items) ? p.items : []
  const FILAS_POR_PAGINA = 20

  const esBs = p.moneda === 'bs'
  const simbolo = esBs ? 'Bs.' : '$'
  const ivaPct = p.iva_porcentaje === undefined || p.iva_porcentaje === null ? 16 : Number(p.iva_porcentaje)
  const sinIva = ivaPct === 0
  const logoSrc = obtenerLogoDataUri()

  const grupos = []
  for (let i = 0; i < items.length; i += FILAS_POR_PAGINA) {
    grupos.push(items.slice(i, i + FILAS_POR_PAGINA))
  }
  if (grupos.length === 0) grupos.push([])

  const totalPag = grupos.length

  const fechaFmt = dia && mes && anio ? `${dia}/${mes}/${anio}` : String(p.fecha || '')
  const clienteNombre = esc(p.cliente_nombre || 'Sin cliente')
  const clienteExtra = [
    p.cliente_documento ? `RIF/CI: ${p.cliente_documento}` : '',
    p.cliente_direccion || '',
    p.cliente_telefono ? `Tel: ${p.cliente_telefono}` : ''
  ]
    .filter(Boolean)
    .map(esc)
    .join(' · ')
  const tipoCompraTxt = p.tipo_compra === 'credito' ? 'Crédito' : 'Contado'

  const renderCabecera = () => `
    <div class="cabecera">
      <div class="negocio">
        ${logoSrc ? `<img src="${logoSrc}" class="logo" alt="Logo" />` : ''}
        <div class="nombre">TRUCKS ALCA, C.A.</div>
        <div>RIF: J-507712621</div>
        <div>CALLE 17 SUR CRUCE CON CARRERA 16 LOCAL NRO 1, SECTOR PUEBLO NUEVO SUR, EL TIGRE, ANZOÁTEGUI.</div>
        <div>Teléfonos: 0414-2328849</div>
      </div>
      <div class="doc-box">
        <div class="tipo">PRESUPUESTO</div>
        <div class="nro">${esc(p.codigo)}</div>
        <div>${esc(fechaFmt)}</div>
        <div class="sub">${esc(tipoCompraTxt.toUpperCase())}</div>
      </div>
    </div>
    <div class="meta">
      <div>
        <span>Cliente:</span> <strong>${clienteNombre}</strong>${clienteExtra ? `<br><span>${clienteExtra}</span>` : ''}
      </div>
      <div style="text-align: right; white-space: nowrap">
        <span>Tipo de compra:</span> ${esc(tipoCompraTxt)}<br>
        <span>Moneda:</span> ${esBs ? 'Bolívares (Bs.)' : 'Dólares ($)'}
      </div>
    </div>`

  const paginasHtml = grupos
    .map((grupo, pagIdx) => {
      const numPag = pagIdx + 1
      const esUltima = numPag === totalPag
      const filasHtml = grupo
        .map((it) => {
          const pu = esBs ? it.precio_unitario_bs : it.precio_unitario_usd
          const sub = esBs ? it.subtotal_bs : it.subtotal_usd
          return `<tr>
            <td class="cant">${it.cantidad}</td>
            <td class="cant">${esc(it.unidad || 'UND')}</td>
            <td>${it.producto_codigo ? `<strong>${esc(it.producto_codigo)}</strong> ` : ''}${esc(it.descripcion)}</td>
            <td class="cant">${esc(it.marca || '')}</td>
            <td class="num">${fmtNum(pu)}</td>
            <td class="num">${fmtNum(sub)}</td>
          </tr>`
        })
        .join('')

      const bloqueTotales = esUltima
        ? `<div class="resumen-final">
            <div class="observaciones">${p.observaciones ? `<strong>Observaciones:</strong> ${esc(p.observaciones)}` : ''}</div>
            <div class="totales">
              ${
                sinIva
                  ? `<div class="fila total"><span>Total ${simbolo} (Sin IVA)</span><span>${fmtNum(esBs ? p.total_bs : p.total_usd)}</span></div>`
                  : `<div class="fila"><span>Subtotal ${simbolo}</span><span>${fmtNum(esBs ? p.subtotal_bs : p.subtotal_usd)}</span></div>
                     <div class="fila"><span>I.V.A ${esc(ivaPct)}%</span><span>${fmtNum(esBs ? p.iva_bs : p.iva_usd)}</span></div>
                     <div class="fila total"><span>Total ${simbolo} (Base + IVA)</span><span>${fmtNum(esBs ? p.total_bs : p.total_usd)}</span></div>`
              }
            </div>
          </div>`
        : `<div class="continua">Continúa en la siguiente página…</div>`

      return `
      <section class="hoja">
        ${renderCabecera()}
        <div class="cuerpo-items">
          <table class="items">
            <thead>
              <tr>
                <th class="cant" style="width: 12mm">Cant.</th>
                <th class="cant" style="width: 14mm">Unid.</th>
                <th>Descripción</th>
                <th class="cant" style="width: 24mm">Marca</th>
                <th class="num" style="width: 26mm">P.U. (${simbolo})</th>
                <th class="num" style="width: 28mm">Total (${simbolo})</th>
              </tr>
            </thead>
            <tbody>
              ${filasHtml}
            </tbody>
          </table>
          ${bloqueTotales}
        </div>
        <footer class="pie-hoja">
          <div class="firmas">
            <div>Solicitado por${p.solicitado_por ? `: ${esc(p.solicitado_por)}` : ''}</div>
            <div>Aprobado por${p.aprobado_por ? `: ${esc(p.aprobado_por)}` : ''}</div>
            <div>Cliente (Firma / Sello)</div>
          </div>
          <div class="paginacion">Página ${numPag} de ${totalPag}</div>
        </footer>
      </section>`
    })
    .join('')

  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8" />
<style>
  @page { size: Letter; margin: 0; }
  * { box-sizing: border-box; }
  body { font-family: 'Segoe UI', Arial, sans-serif; font-size: 11px; color: #111; margin: 0; padding: 0; }
  .hoja {
    width: 215.9mm;
    height: 277mm;
    padding: 12mm 16mm 10mm 16mm;
    display: flex;
    flex-direction: column;
    page-break-after: always;
    break-after: page;
  }
  .hoja:last-child { page-break-after: auto; break-after: auto; }
  .cabecera { display: flex; justify-content: space-between; align-items: flex-start; gap: 18px; }
  .logo { max-width: 50mm; max-height: 20mm; object-fit: contain; margin-bottom: 3px; }
  .negocio { font-size: 10.5px; line-height: 1.35; max-width: 118mm; }
  .negocio .nombre { font-weight: 700; font-size: 13px; }
  .doc-box { border: 1.5px solid #222; padding: 7px 14px; text-align: center; min-width: 54mm; }
  .doc-box .tipo { font-weight: 700; font-size: 13.5px; letter-spacing: .5px; }
  .doc-box .nro { font-weight: 700; font-size: 13px; margin-top: 2px; }
  .doc-box .sub { margin-top: 4px; font-size: 9.5px; letter-spacing: .8px; border-top: 1px solid #999; padding-top: 3px; }
  .meta { margin-top: 7px; display: flex; justify-content: space-between; gap: 20px; font-size: 11px; padding-bottom: 6px; border-bottom: 1px solid #ccc; }
  .meta span { color: #555; }
  .cuerpo-items { flex: 1; display: flex; flex-direction: column; }
  table.items { width: 100%; border-collapse: collapse; margin-top: 6px; }
  table.items th { border-bottom: 2px solid #222; text-align: left; padding: 4px 5px; font-size: 10px; text-transform: uppercase; letter-spacing: .4px; }
  table.items td { border-bottom: 1px solid #e0e0e0; padding: 3px 5px; vertical-align: top; font-size: 10px; line-height: 1.2; }
  table.items td.num { text-align: right; white-space: nowrap; }
  table.items th.num { text-align: center; white-space: nowrap; }
  table.items td.cant, table.items th.cant { text-align: center; white-space: nowrap; }
  .resumen-final { margin-top: 10px; display: flex; justify-content: space-between; align-items: flex-start; gap: 18px; }
  .observaciones { flex: 1; font-size: 10.5px; color: #333; line-height: 1.35; }
  .totales { margin-left: auto; width: 76mm; }
  .totales .fila { display: flex; justify-content: space-between; padding: 3px 0; font-size: 11px; }
  .totales .total { border-top: 2px solid #222; font-weight: 700; font-size: 13px; padding-top: 5px; margin-top: 4px; }
  .continua { margin-top: 8px; text-align: right; font-size: 10px; font-style: italic; color: #555; }
  .pie-hoja { margin-top: auto; padding-top: 6mm; border-top: 1px solid #bbb; }
  .firmas { margin-top: 8mm; display: flex; gap: 18mm; }
  .firmas div { flex: 1; border-top: 1px solid #333; padding-top: 4px; text-align: center; font-size: 10.5px; }
  .paginacion { margin-top: 4mm; text-align: right; font-size: 10px; font-weight: 600; color: #444; }
</style>
</head>
<body>
  ${paginasHtml}
</body>
</html>`
}

async function cargarVentanaHtml(html) {
  const win = new BrowserWindow({
    show: false,
    webPreferences: { offscreen: true }
  })
  await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html))
  return win
}

export async function imprimirPresupuesto(presupuesto, nombreImpresora = '', copias = 1) {
  const totalCopias = Math.max(1, Math.floor(Number(copias) || 1))
  const silent = Boolean(nombreImpresora)
  const win = await cargarVentanaHtml(htmlPresupuesto(presupuesto))
  try {
    const iteraciones = silent ? totalCopias : 1
    for (let i = 0; i < iteraciones; i++) {
      await new Promise((resolve, reject) => {
        win.webContents.print(
          {
            silent,
            deviceName: nombreImpresora || undefined,
            printBackground: true,
            pageSize: 'Letter',
            margins: { marginType: 'none' },
            ...(silent ? {} : { copies: totalCopias })
          },
          (ok, err) => (ok ? resolve() : reject(new Error(err || 'Error al imprimir')))
        )
      })
    }
  } finally {
    win.destroy()
  }
}

export async function descargarPdfPresupuesto(presupuesto) {
  const { canceled, filePath } = await dialog.showSaveDialog({
    title: 'Guardar presupuesto en PDF',
    defaultPath: `Presupuesto-${presupuesto.codigo || '0000'}.pdf`,
    filters: [{ name: 'Archivo PDF', extensions: ['pdf'] }]
  })
  if (canceled || !filePath) return { guardado: false }

  const win = await cargarVentanaHtml(htmlPresupuesto(presupuesto))
  try {
    const buffer = await win.webContents.printToPDF({
      pageSize: 'Letter',
      printBackground: true,
      preferCSSPageSize: true,
      margins: { top: 0, bottom: 0, left: 0, right: 0 }
    })
    writeFileSync(filePath, buffer)
    return { guardado: true, filePath }
  } finally {
    win.destroy()
  }
}
