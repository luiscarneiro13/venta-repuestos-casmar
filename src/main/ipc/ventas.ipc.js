import { registrar } from './registro.js'
import { conPermiso } from './permisos.js'
import * as ventasService from '../services/ventas.service.js'

export function registerVentasIpc() {
  registrar('ventas:fechaMasAntigua', () => ventasService.obtenerFechaMasAntigua())
  registrar('ventas:listar', () => ventasService.listarVentas())
  registrar('ventas:listarHoy', () => ventasService.listarVentasDeHoy())
  registrar('ventas:totalesProductosHoy', () => ventasService.totalesProductosHoy())
  registrar('ventas:listarConFiltros', (_event, filtros) => ventasService.listarVentasConFiltros(filtros))
  registrar('ventas:graficoVentasTotales', (_event, periodo, desde, hasta) =>
    ventasService.graficoVentasTotales(periodo, desde, hasta)
  )
  registrar('ventas:crear', conPermiso('ventas.crear', (_event, venta) => ventasService.crearVenta(venta)))
  registrar('ventas:detalle', (_event, id) => ventasService.obtenerVentaConDetalle(id))
  registrar('ventas:anular', conPermiso('ventas.anular', (_event, id, motivo, usuarioId) => ventasService.anularVenta(id, motivo, usuarioId)))
  registrar('ventas:eliminar', conPermiso('ventas.eliminar', (_event, id) => ventasService.eliminarFactura(id)))
  registrar('ventas:siguienteCorrelativo', (_event, tipoDocumento) =>
    ventasService.obtenerSiguienteCorrelativo(tipoDocumento)
  )
  registrar('ventas:siguienteControl', () => ventasService.obtenerSiguienteControl())
  registrar('ventas:asignarControl', conPermiso('ventas.crear', (_event, ventaId, numeroControl) =>
    ventasService.asignarNumeroControl(ventaId, numeroControl)))
  registrar(
    'ventas:reemitirFactura',
    conPermiso('ventas.crear', (_event, datos) => ventasService.reemitirFactura(datos))
  )
}
