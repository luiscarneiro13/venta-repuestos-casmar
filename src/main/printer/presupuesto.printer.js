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
  const FILAS_POR_PAGINA = 13

  const esBs = p.moneda === 'bs'
  const simbolo = esBs ? 'Bs.' : '$'
  const logoSrc = obtenerLogoDataUri()

  const grupos = []
  for (let i = 0; i < items.length; i += FILAS_POR_PAGINA) {
    grupos.push(items.slice(i, i + FILAS_POR_PAGINA))
  }
  if (grupos.length === 0) grupos.push([])

  const totalPag = grupos.length

  const renderCabecera = () => `
    <div class="top-hdr">
      <div>${logoSrc ? `<img src="${logoSrc}" class="top-logo" alt="Logo" />` : '<strong>TRUCKS ALCA, C.A.</strong>'}</div>
      <div class="top-title">PRESUPUESTO</div>
      <div class="top-spacer"></div>
    </div>

    <table>
      <tr>
        <td style="width: 68%; vertical-align: top">
          <div><strong>TRUCKS ALCA, C.A.</strong></div>
          <div><strong>Rif: J- 507712621</strong></div>
          <div><strong>Dirección: CALLE 17 SUR CRUCE CON CARRERA 16 LOCAL NRO<br/>LOCAL 1 SECTOR PUEBLO NUEVO SUR EL TIGRE ANZOATEGUI .</strong></div>
          <div style="margin-top: 3px"><strong>Teléfonos: 0414-2328849</strong></div>
        </td>
        <td style="width: 32%; padding: 0; vertical-align: top">
          <table>
            <tr>
              <td style="border-top: none; border-left: none"><strong>Numero de Orden:</strong></td>
              <td class="c" style="border-top: none; border-right: none"><strong>${esc(p.codigo)}</strong></td>
            </tr>
            <tr>
              <td style="border-left: none"><strong>Fecha:</strong></td>
              <td class="c" style="border-right: none">${esc(dia)} &nbsp; ${esc(mes)} &nbsp; ${esc(anio)}</td>
            </tr>
            <tr>
              <td rowspan="2" style="border-left: none; border-bottom: none"><strong>Tipo de Compra:</strong></td>
              <td style="border-right: none">Contado: ${p.tipo_compra !== 'credito' ? '<strong>X</strong>' : ''}</td>
            </tr>
            <tr>
              <td style="border-right: none; border-bottom: none">Crédito: ${p.tipo_compra === 'credito' ? '<strong>X</strong>' : ''}</td>
            </tr>
          </table>
        </td>
      </tr>
    </table>

    <table>
      <tr><td class="sec-bar" style="border-top: none">DATOS DEL CLIENTE</td></tr>
      <tr><td>Nombre: ${esc(p.cliente_nombre)}</td></tr>
      <tr><td>Rif: ${esc(p.cliente_documento || '')}</td></tr>
      <tr><td>Dirección: ${esc(p.cliente_direccion || '')}</td></tr>
      <tr><td>Teléfonos: ${esc(p.cliente_telefono || '')}</td></tr>
    </table>`

  const paginasHtml = grupos
    .map((grupo, pagIdx) => {
      const numPag = pagIdx + 1
      const esUltima = numPag === totalPag
      const filas = [...grupo]
      while (filas.length < FILAS_POR_PAGINA) filas.push(null)

      const filasHtml = filas
        .map((it, idx) => {
          const idxGlobal = pagIdx * FILAS_POR_PAGINA + idx
          if (!it) {
            return `<tr>
              <td class="c">${idxGlobal + 1}</td>
              <td></td><td></td><td></td><td></td><td class="r">0,00</td>
            </tr>`
          }
          const pu = esBs ? it.precio_unitario_bs : it.precio_unitario_usd
          const sub = esBs ? it.subtotal_bs : it.subtotal_usd
          return `<tr>
            <td class="c">${it.cantidad}</td>
            <td class="c">${esc(it.unidad || 'UND')}</td>
            <td>${it.producto_codigo ? `<strong>${esc(it.producto_codigo)}</strong> ` : ''}${esc(it.descripcion)}</td>
            <td class="c">${esc(it.marca || '')}</td>
            <td class="r">${fmtNum(pu)}</td>
            <td class="r">${fmtNum(sub)}</td>
          </tr>`
        })
        .join('')

      const filaTotales = esUltima
        ? `<tr>
            <td colspan="4" rowspan="2" style="vertical-align: top"><em>Observaciones:</em> ${esc(p.observaciones || '')}</td>
            <td class="c" style="font-size: 9.5px">I.V.A ${esc(p.iva_porcentaje ?? 16)}% (Base x ${esc(p.iva_porcentaje ?? 16)}%)</td>
            <td class="r">${fmtNum(esBs ? p.iva_bs : p.iva_usd)}</td>
          </tr>
          <tr>
            <td class="c" style="font-size: 9.5px"><strong>Total ${simbolo} (Base + IVA)</strong></td>
            <td class="r"><strong>${fmtNum(esBs ? p.total_bs : p.total_usd)}</strong></td>
          </tr>`
        : `<tr>
            <td colspan="4" rowspan="2" style="vertical-align: top"><em>Observaciones:</em> ${esc(p.observaciones || '')}</td>
            <td class="c" style="font-size: 9.5px">Subtotal pág.</td>
            <td class="r">—</td>
          </tr>
          <tr>
            <td class="c" style="font-size: 9.5px"><strong>Continúa…</strong></td>
            <td class="r">—</td>
          </tr>`

      return `
      <section class="hoja">
        ${renderCabecera()}
        <div class="cuerpo-items">
          <table>
            <thead>
              <tr>
                <th style="width: 42px; border-top: none">Cant.</th>
                <th style="width: 52px; border-top: none">Unid.</th>
                <th style="border-top: none">Descripción</th>
                <th style="width: 95px; border-top: none">Marca</th>
                <th style="width: 68px; border-top: none">P.U.</th>
                <th style="width: 78px; border-top: none">Total</th>
              </tr>
            </thead>
            <tbody>
              ${filasHtml}
              ${filaTotales}
            </tbody>
          </table>
        </div>
        <footer class="pie-hoja">
          <table>
            <tr>
              <td colspan="2" class="sec-bar" style="width: 68%">POR TRUCKS ALCA, C.A.</td>
              <td class="sec-bar" style="width: 32%">CLIENTE</td>
            </tr>
            <tr>
              <td style="width: 22%">Solicitado Por:</td>
              <td style="width: 46%">${esc(p.solicitado_por || '')}</td>
              <td rowspan="2" style="vertical-align: top">Firma: &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; Sello:</td>
            </tr>
            <tr>
              <td>Aprobado Por:</td>
              <td>${esc(p.aprobado_por || '')}</td>
            </tr>
          </table>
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
  @page { size: letter; margin: 0; }
  * { box-sizing: border-box; }
  body { font-family: Arial, Helvetica, sans-serif; font-size: 10.5px; color: #111; margin: 0; padding: 0; }
  .hoja {
    width: 215.9mm;
    height: 277mm;
    padding: 12mm;
    display: flex;
    flex-direction: column;
    page-break-after: always;
    break-after: page;
  }
  .hoja:last-child { page-break-after: auto; break-after: auto; }
  .cuerpo-items { flex: 1; }
  .pie-hoja { margin-top: auto; }
  .paginacion { margin-top: 4mm; text-align: right; font-size: 10px; font-weight: 600; color: #444; }
  table { width: 100%; border-collapse: collapse; }
  td, th { border: 1px solid #444; padding: 3px 6px; }
  th { background: #fff; font-weight: bold; text-align: center; }
  .c { text-align: center; }
  .r { text-align: right; }
  .top-hdr { display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px; }
  .top-logo { width: 140px; height: auto; object-fit: contain; }
  .top-title { flex: 1; text-align: center; font-size: 15px; font-weight: bold; letter-spacing: 0.5px; }
  .top-spacer { width: 140px; }
  .sec-bar { background: #f2e4e4; text-align: center; font-weight: bold; font-style: italic; }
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

export async function imprimirPresupuesto(presupuesto, deviceName = '') {
  const win = await cargarVentanaHtml(htmlPresupuesto(presupuesto))
  try {
    await new Promise((resolve, reject) => {
      win.webContents.print(
        {
          silent: Boolean(deviceName),
          deviceName: deviceName || undefined,
          printBackground: true,
          pageSize: 'Letter',
          margins: { marginType: 'none' }
        },
        (ok, err) => (ok ? resolve() : reject(new Error(err || 'Error al imprimir')))
      )
    })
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
