import * as configuracionRepo from '../repositories/configuracion.repo.js'
import * as ventasRepo from '../repositories/ventas.repo.js'
import { presupuestosRepo } from '../repositories/presupuestos.repo.js'

const IVA_DEFAULT = 16

// Porcentaje de IVA que se suma al final de cada venta (total = base + IVA).
export function obtenerIva() {
  const numero = Number(configuracionRepo.obtener('iva_porcentaje'))
  return Number.isFinite(numero) && numero >= 0 ? numero : IVA_DEFAULT
}

export function guardarIva(porcentaje) {
  const numero = Number(porcentaje)
  if (!Number.isFinite(numero) || numero < 0 || numero > 100) {
    throw new Error('El porcentaje de IVA debe ser un número entre 0 y 100')
  }
  configuracionRepo.guardar('iva_porcentaje', String(numero))
  return numero
}

// Datos fiscales del negocio: se imprimen en el encabezado de las facturas,
// notas de entrega y reportes en hoja carta. Todos opcionales; si están
// vacíos el documento solo lleva el logo.
const CLAVES_NEGOCIO = {
  nombre: 'negocio_nombre',
  rif: 'negocio_rif',
  direccion: 'negocio_direccion',
  telefono: 'negocio_telefono'
}

export function obtenerNegocio() {
  return {
    nombre: configuracionRepo.obtener(CLAVES_NEGOCIO.nombre) || '',
    rif: configuracionRepo.obtener(CLAVES_NEGOCIO.rif) || '',
    direccion: configuracionRepo.obtener(CLAVES_NEGOCIO.direccion) || '',
    telefono: configuracionRepo.obtener(CLAVES_NEGOCIO.telefono) || ''
  }
}

export function guardarNegocio(datos = {}) {
  for (const campo of Object.keys(CLAVES_NEGOCIO)) {
    const valor = String(datos[campo] ?? '').trim()
    configuracionRepo.guardar(CLAVES_NEGOCIO[campo], valor || null)
  }
  return obtenerNegocio()
}

// Correlativos próximos configurables por tipo de documento.
const CAMPOS_CORRELATIVO = [
  {
    campo: 'factura',
    clave: 'correlativo_factura_siguiente',
    etiqueta: 'factura',
    articulo: 'una',
    formatear: (n) => String(n).padStart(4, '0'),
    existe: (codigo) => ventasRepo.existeNumeroTicket(codigo)
  },
  {
    campo: 'nota_entrega',
    clave: 'correlativo_nota_entrega_siguiente',
    etiqueta: 'nota de entrega',
    articulo: 'una',
    formatear: (n) => 'NE-' + String(n).padStart(4, '0'),
    existe: (codigo) => ventasRepo.existeNumeroTicket(codigo)
  },
  {
    campo: 'presupuesto',
    clave: 'correlativo_presupuesto_siguiente',
    etiqueta: 'presupuesto',
    articulo: 'un',
    formatear: (n) => String(n).padStart(4, '0'),
    existe: (codigo) => presupuestosRepo.existeCodigo(codigo)
  }
]

export function obtenerCorrelativos() {
  return {
    factura: ventasRepo.siguienteCorrelativoNumero('factura'),
    nota_entrega: ventasRepo.siguienteCorrelativoNumero('nota_entrega'),
    presupuesto: presupuestosRepo.siguienteCodigoNumero(),
    factura_formato: ventasRepo.siguienteCorrelativo('factura'),
    nota_entrega_formato: ventasRepo.siguienteCorrelativo('nota_entrega'),
    presupuesto_formato: presupuestosRepo.siguienteCodigo()
  }
}

export function guardarCorrelativos(datos = {}) {
  const pares = []
  for (const def of CAMPOS_CORRELATIVO) {
    if (datos[def.campo] === undefined) continue
    const crudo = datos[def.campo]
    const n =
      typeof crudo === 'number'
        ? crudo
        : crudo === null || String(crudo).trim() === ''
          ? NaN
          : Number(crudo)
    if (!Number.isInteger(n) || n < 1) {
      throw new Error(`El correlativo de ${def.etiqueta} debe ser un número entero mayor o igual a 1.`)
    }
    const formato = def.formatear(n)
    if (def.existe(formato)) {
      throw new Error(`El correlativo ${formato} ya fue usado en ${def.articulo} ${def.etiqueta} existente.`)
    }
    pares.push([def.clave, String(n)])
    if (def.campo === 'factura') {
      pares.push(['correlativo_control_siguiente', '00-' + String(n).padStart(6, '0')])
    }
  }

  if (pares.length === 0) {
    throw new Error('Debe indicar al menos un correlativo para guardar.')
  }

  configuracionRepo.guardarVarios(pares)
  return obtenerCorrelativos()
}
