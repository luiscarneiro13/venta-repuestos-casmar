<template>
  <section>
    <div class="view-header">
      <div>
        <RouterLink to="/indicadores" class="back-link">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M15 5l-7 7 7 7" />
          </svg>
          Indicadores
        </RouterLink>
        <h1>Ventas del día</h1>
        <p>Resumen del turno de hoy.</p>
      </div>
      <div style="display: flex; gap: 10px">
        <button class="btn btn-outline" :disabled="ventasFiltradas.length === 0" @click="exportarExcel">
          Exportar a Excel
        </button>
        <button class="btn btn-primary" :disabled="!cajaObjetivo" @click="abrirCierre">Cerrar caja del día</button>
      </div>
    </div>

    <p v-if="error" class="warning-box">{{ error }}</p>

    <div class="kpi-grid" style="grid-template-columns: repeat(4, 1fr)">
      <KpiCard
        lbl="Ventas de contado"
        :val="formatUsd(totalContadoUsd)"
        :sub-bold="formatMontoBs(totalContadoBs)"
        :sub="`· ${ventasActivas.length} ventas`"
      />
      <KpiCard lbl="Tasa BCV (USD)" :val="formatMontoBs(tasasDelDia.bcv)" sub="Bs por dólar · hoy" />
      <KpiCard lbl="Tasa USDT" :val="formatMontoBs(tasasDelDia.usdt)" sub="Bs por USDT · hoy" />
      <KpiCard lbl="Unidades" :val="String(unidadesHoy)" sub="Vendidas hoy" />
    </div>

    <div class="card" style="padding: 14px 16px; margin-bottom: 16px">
      <div class="filters" style="align-items: flex-end; flex-wrap: wrap">
        <div class="login-field" style="margin-bottom: 0; flex: 1; min-width: 240px">
          <label class="field-label" for="ventas-dia-buscar">Buscar</label>
          <input
            id="ventas-dia-buscar"
            v-model="filtros.buscar"
            class="input"
            type="text"
            placeholder="Buscar por control, factura, cliente o usuario…"
          />
        </div>
        <div class="login-field" style="margin-bottom: 0; min-width: 170px">
          <label class="field-label" for="ventas-dia-estado">Estado</label>
          <select id="ventas-dia-estado" v-model="filtros.estado" class="input">
            <option value="">Todos los estados</option>
            <option value="activa">Activa</option>
            <option value="anulada">Anulada</option>
          </select>
        </div>
        <div class="login-field" style="margin-bottom: 0; min-width: 185px">
          <label class="field-label" for="ventas-dia-documento">Documento</label>
          <select id="ventas-dia-documento" v-model="filtros.documento" class="input">
            <option value="">Todos los documentos</option>
            <option value="factura">Factura</option>
            <option value="nota_entrega">Nota de entrega</option>
          </select>
        </div>
        <button v-if="hayFiltrosActivos" class="btn btn-outline" type="button" @click="limpiarFiltros">
          Limpiar filtros
        </button>
      </div>
    </div>

    <div class="card">
      <table>
        <thead>
          <tr>
            <th>Ticket</th>
            <th>Control</th>
            <th>Documento</th>
            <th>Cliente</th>
            <th>Usuario</th>
            <th>Unidades</th>
            <th>Total USD</th>
            <th>Total Bs</th>
            <th>Tasa aplicada</th>
            <th>Fecha/hora</th>
            <th>Estado</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="v in ventasFiltradas" :key="v.id">
            <td class="num">{{ v.numero_ticket }}</td>
            <td class="num muted">{{ v.numero_control || '—' }}</td>
            <td>
              <span class="tag" :class="v.tipo_documento === 'nota_entrega' ? 'tag-anulada' : 'tag-parcial'">
                {{ etiquetaDocumento(v) }}
              </span>
            </td>
            <td>{{ v.cliente_nombre || 'Sin cliente' }}</td>
            <td>{{ v.usuario_nombre || '—' }}</td>
            <td class="num">{{ v.cantidad_unidades }}</td>
            <td class="num">{{ formatUsd(v.total_usd) }}</td>
            <td class="num muted">{{ formatMontoBs(v.total_bs) }}</td>
            <td class="num muted">
              {{ tasaMostrada(v).toLocaleString('es-VE', { minimumFractionDigits: 2 }) }} Bs
            </td>
            <td>{{ formatFechaHoraUtc(v.creado_en) }}</td>
            <td><StatusTag :estado="v.estado" /></td>
            <td style="white-space: nowrap">
              <button class="icon-btn" title="Ver venta" @click="verVenta(v)">👁</button>
              <button
                v-if="v.estado === 'activa'"
                class="icon-btn"
                title="Reimprimir"
                @click="verVenta(v)"
              >
                🖨
              </button>
              <button class="icon-btn" title="Descargar PDF" @click="descargarPdfVenta(v.id)">📄</button>
              <button
                v-if="v.estado !== 'anulada' && puedeAnular"
                class="icon-btn icon-btn-danger"
                title="Anular venta"
                @click="pedirAnular(v)"
              >
                🗑
              </button>
              <button
                v-if="v.tipo_documento !== 'nota_entrega' && puedeEliminar"
                class="icon-btn icon-btn-danger"
                title="Eliminar factura definitivamente (Super Admin)"
                @click="pedirEliminar(v)"
              >
                ✕
              </button>
            </td>
          </tr>
          <tr v-if="!cargando && ventas.length === 0">
            <td colspan="12" class="muted">Todavía no hay ventas registradas hoy.</td>
          </tr>
          <tr v-else-if="!cargando && ventasFiltradas.length === 0">
            <td colspan="12" class="muted">No hay ventas que coincidan con los filtros.</td>
          </tr>
        </tbody>
      </table>
    </div>

    <BaseModal v-if="modalCierre.abierto" title="Confirmar cierre de caja" @close="cerrarModalCierre">
      <p v-if="modalCierre.cargando" class="muted">Calculando totales…</p>
      <template v-else-if="modalCierre.resumen">
        <p class="muted">
          Caja abierta el <strong>{{ formatearFecha(modalCierre.resumen.caja.abierta_en) }}</strong> por
          {{ modalCierre.resumen.caja.usuario_apertura_nombre }}.
        </p>
        <div class="ticket">
          <div class="line"><span>Ventas de contado</span><span>{{ formatUsd(modalCierre.resumen.totales.contadoUsd) }}</span></div>
          <div class="line muted"><span></span><span>{{ formatMontoBs(modalCierre.resumen.totales.contadoBs) }}</span></div>
        </div>
        <div class="login-field" style="margin-top: 14px">
          <label class="field-label" for="cierre-tasa-bcv">Tasa de cierre BCV (Bs por USD)</label>
          <input
            id="cierre-tasa-bcv"
            :value="modalCierre.tasaCierre" class="input num"
            inputmode="numeric" placeholder="0,00"
            @keydown="bloquearNoDigitos" @input="onTasaCierreInput('bcv', $event)"
          />
        </div>
        <div class="login-field">
          <label class="field-label" for="cierre-tasa-usdt">Tasa de cierre USDT (Bs por USDT)</label>
          <input
            id="cierre-tasa-usdt"
            :value="modalCierre.tasaCierreUsdt" class="input num"
            inputmode="numeric" placeholder="0,00"
            @keydown="bloquearNoDigitos" @input="onTasaCierreInput('usdt', $event)"
          />
        </div>
        <p class="muted" style="font-size: 11px">Esta acción no se puede deshacer.</p>
      </template>
      <p v-if="modalCierre.error" class="warning-box">{{ modalCierre.error }}</p>
      <p v-if="modalCierre.errorImpresion" class="warning-box">
        La caja se cerró, pero no se pudo imprimir el reporte: {{ modalCierre.errorImpresion }}
      </p>
      <template #footer>
        <template v-if="modalCierre.errorImpresion">
          <button class="btn btn-outline" type="button" @click="modalCierre.abierto = false">Cerrar sin imprimir</button>
          <button class="btn btn-primary" type="button" @click="imprimirReporteCierre(modalCierre.cajaCerrada)">Reintentar</button>
        </template>
        <template v-else>
          <button class="btn btn-outline" type="button" :disabled="modalCierre.imprimiendoReporte" @click="cerrarModalCierre">Cancelar</button>
          <button
            class="btn btn-primary"
            type="button"
            :disabled="modalCierre.guardando || modalCierre.imprimiendoReporte"
            @click="confirmarCierre"
          >
            {{ modalCierre.guardando ? 'Cerrando…' : modalCierre.imprimiendoReporte ? 'Imprimiendo reporte…' : 'Confirmar cierre' }}
          </button>
        </template>
      </template>
    </BaseModal>

    <BaseModal v-if="modalVer.abierto" :title="`Venta ${modalVer.venta?.numero_ticket || ''}`" @close="cerrarModalVer">
      <p v-if="modalVer.errorImpresion" class="warning-box">No se pudo imprimir la factura: {{ modalVer.errorImpresion }}</p>
      <p v-if="modalVer.cargando" class="muted">Cargando…</p>
      <template v-else-if="modalVer.venta">
        <div class="ticket">
          <div class="line"><span>Nro.</span><span>{{ modalVer.venta.numero_ticket }}</span></div>
          <div v-if="modalVer.venta.numero_control" class="line"><span>Nro. Control</span><span>{{ modalVer.venta.numero_control }}</span></div>
          <div class="line"><span>Cliente</span><span>{{ modalVer.venta.cliente_nombre || 'Sin cliente' }}</span></div>
          <div class="line"><span>Atendido por</span><span>{{ modalVer.venta.usuario_nombre || '—' }}</span></div>
          <div class="line"><span>Tasa BCV (USD)</span><span>{{ formatMontoBs(tasaBcvMostrada(modalVer.venta)) }}</span></div>
          <div class="line">
            <span>Documento</span><span>{{ etiquetaDocumento(modalVer.venta) }}</span>
          </div>
          <div class="line"><span>Estado</span><span><StatusTag :estado="modalVer.venta.estado" /></span></div>
          <div v-if="modalVer.venta.estado === 'anulada'" class="line muted">
            <span>Anulada el</span><span>{{ formatFechaHoraUtc(modalVer.venta.anulado_en) }}</span>
          </div>
          <div v-if="modalVer.venta.estado === 'anulada'" class="line muted">
            <span>Anulada por</span><span>{{ modalVer.venta.usuario_anulacion_nombre || '—' }}</span>
          </div>
          <div v-if="modalVer.venta.anulado_motivo" class="line muted">
            <span>Motivo</span><span>{{ modalVer.venta.anulado_motivo }}</span>
          </div>
          <hr />
          <div v-for="item in modalVer.venta.items" :key="item.id" class="line">
            <span>{{ item.cantidad }} × {{ item.producto_nombre }}</span>
            <span>
              {{ formatUsd(item.subtotal_usd) }}
              <span class="muted" style="font-size: 10.5px; display: block; text-align: right">
                {{ formatMontoBs(item.subtotal_bs) }}
              </span>
            </span>
          </div>
          <hr />
          <template v-if="modalVer.venta.iva_bs != null && modalVer.venta.iva_porcentaje > 0">
            <div class="line muted">
              <span>Subtotal sin IVA</span>
              <span>{{ formatUsd(sumaItems('subtotal_usd')) }} · {{ formatMontoBs(sumaItems('subtotal_bs')) }}</span>
            </div>
            <div class="line muted">
              <span>IVA {{ modalVer.venta.iva_porcentaje }}%</span>
              <span>{{ formatUsd(modalVer.venta.iva_usd) }} · {{ formatMontoBs(modalVer.venta.iva_bs) }}</span>
            </div>
          </template>
          <div class="line" style="font-weight: 600"><span>Total</span><span>{{ formatUsd(modalVer.venta.total_usd) }}</span></div>
          <div class="line muted"><span>Total en bolívares</span><span>{{ formatMontoBs(modalVer.venta.total_bs) }}</span></div>
        </div>

        <div
          v-if="modalVer.venta.tipo_documento === 'factura' && modalVer.venta.estado === 'activa' && !modalVer.pasoCopia"
          class="reemision-box"
        >
          <div class="login-field" style="margin-bottom: 0">
            <label class="field-label" for="ver-nro-control">Nro. Control</label>
            <input
              id="ver-nro-control"
              v-model="modalVer.nuevoNumeroControl"
              class="input num"
              placeholder="00-000001"
              :disabled="modalVer.imprimiendo"
            />
          </div>
          <p class="muted" style="font-size: 11px; margin: 6px 0 0">
            Si cambias el Nro. Control para imprimir en otra hoja, la factura anterior quedará anulada y se emitirá la nueva sin alterar el inventario.
          </p>
        </div>

        <p v-if="modalVer.errorReemision" class="warning-box" style="margin-top: 10px">{{ modalVer.errorReemision }}</p>
        <p
          v-if="modalVer.pasoCopia"
          class="warning-box"
          style="margin-top: 10px; background: var(--accent-light); color: var(--text-primary); border-color: var(--accent)"
        >
          Hoja <strong>ORIGINAL</strong> enviada. Inserta la hoja <strong>COPIA</strong> y pulsa «Imprimir Copia».
        </p>
      </template>
      <template #footer>
        <div
          v-if="modalVer.venta && modalVer.venta.estado === 'activa' && modalVer.venta.tipo_documento !== 'factura'"
          class="copias-fila"
          style="margin-right: auto"
        >
          <span class="muted" style="font-size: 11.5px">Copias:</span>
          <label class="copia-opcion" :class="{ activa: modalVer.copias === 1 }">
            <input type="radio" :value="1" v-model.number="modalVer.copias" :disabled="modalVer.imprimiendo || modalVer.pasoCopia" /> 1
          </label>
          <label class="copia-opcion" :class="{ activa: modalVer.copias === 2 }">
            <input type="radio" :value="2" v-model.number="modalVer.copias" :disabled="modalVer.imprimiendo || modalVer.pasoCopia" /> 2
          </label>
        </div>
        <button class="btn btn-outline" type="button" :disabled="modalVer.imprimiendo" @click="cerrarModalVer">
          {{ modalVer.pasoCopia ? 'Cerrar sin copia' : 'Cerrar' }}
        </button>
        <button
          v-if="modalVer.venta && modalVer.venta.estado === 'activa'"
          :class="['btn', modalVer.pasoCopia ? 'btn-copia' : 'btn-primary']"
          type="button"
          :disabled="modalVer.imprimiendo"
          @click="reimprimirVenta"
        >
          {{
            modalVer.imprimiendo
              ? modalVer.pasoCopia
                ? 'Imprimiendo copia…'
                : 'Imprimiendo…'
              : modalVer.pasoCopia
                ? 'Imprimir Copia'
                : modalVer.venta.tipo_documento === 'factura'
                  ? 'Imprimir Original'
                  : 'Reimprimir'
          }}
        </button>
      </template>
    </BaseModal>

    <ConfirmModal
      v-if="confirmarAnular.abierto"
      title="Anular venta"
      :message="`¿Seguro que deseas anular el ticket ${confirmarAnular.venta?.numero_ticket}? Los productos volverán al inventario y la venta dejará de contar en los totales del día.`"
      confirm-text="Sí, continuar"
      cancel-text="Cancelar"
      @confirm="abrirModalMotivo"
      @cancel="confirmarAnular.abierto = false"
    />

    <BaseModal
      v-if="confirmarEliminar.abierto"
      title="Eliminar factura definitivamente"
      @close="!confirmarEliminar.eliminando && (confirmarEliminar.abierto = false)"
    >
      <p style="margin: 0; font-size: 12.5px; color: var(--text-primary); line-height: 1.5">
        ¿Eliminar por completo la factura <strong>{{ confirmarEliminar.venta?.numero_ticket }}</strong>?
        Desaparecerá del sistema, sus productos volverán al inventario (si estaba activa) y esta acción no se puede deshacer.
      </p>
      <p v-if="confirmarEliminar.error" class="warning-box" style="margin-top: 10px">{{ confirmarEliminar.error }}</p>
      <template #footer>
        <button
          class="btn btn-outline"
          type="button"
          :disabled="confirmarEliminar.eliminando"
          @click="confirmarEliminar.abierto = false"
        >
          Cancelar
        </button>
        <button
          class="btn btn-primary"
          type="button"
          :disabled="confirmarEliminar.eliminando"
          @click="ejecutarEliminacion"
        >
          {{ confirmarEliminar.eliminando ? 'Eliminando…' : 'Sí, eliminar' }}
        </button>
      </template>
    </BaseModal>

    <BaseModal v-if="modalControlPdf.abierto" title="Número de control requerido" @close="modalControlPdf.abierto = false">
      <p class="muted" style="margin-top: 0">
        La factura <strong>{{ modalControlPdf.venta?.numero_ticket }}</strong> aún no tiene número de control registrado.
        Indícalo antes de generar el PDF.
      </p>
      <div class="login-field" style="margin-bottom: 0">
        <label class="field-label" for="pdf-nro-control-hoy">Nro. Control</label>
        <input
          id="pdf-nro-control-hoy"
          v-model="modalControlPdf.numeroControl"
          class="input num"
          placeholder="00-000001"
          :disabled="modalControlPdf.guardando"
          @keyup.enter="confirmarControlYDescargarPdf"
        />
      </div>
      <p v-if="modalControlPdf.error" class="warning-box" style="margin-top: 10px">{{ modalControlPdf.error }}</p>
      <template #footer>
        <button class="btn btn-outline" type="button" :disabled="modalControlPdf.guardando" @click="modalControlPdf.abierto = false">
          Cancelar
        </button>
        <button class="btn btn-primary" type="button" :disabled="modalControlPdf.guardando" @click="confirmarControlYDescargarPdf">
          {{ modalControlPdf.guardando ? 'Guardando…' : 'Guardar y descargar PDF' }}
        </button>
      </template>
    </BaseModal>

    <BaseModal v-if="modalAnular.abierto" title="Motivo de anulación" @close="modalAnular.abierto = false">
      <p class="muted">
        Se anulará el ticket <strong>{{ modalAnular.venta?.numero_ticket }}</strong>. Indica el motivo de la anulación.
      </p>
      <label class="field-label">Motivo</label>
      <textarea v-model="modalAnular.motivo" class="input" rows="3" placeholder="Ej. Error al cobrar, cliente canceló, etc."></textarea>
      <p v-if="modalAnular.error" class="warning-box">{{ modalAnular.error }}</p>
      <template #footer>
        <button class="btn btn-outline" type="button" @click="modalAnular.abierto = false">Cancelar</button>
        <button class="btn btn-primary" type="button" :disabled="modalAnular.guardando" @click="ejecutarAnulacion">
          {{ modalAnular.guardando ? 'Anulando…' : 'Anular venta' }}
        </button>
      </template>
    </BaseModal>
  </section>
</template>

<script setup>
import { puedeHacer } from '../composables/usePermisos'
import { computed, onMounted, reactive, ref } from 'vue'
import { alCambiar } from '../composables/useEventos'
import BaseModal from '../components/BaseModal.vue'
import ConfirmModal from '../components/ConfirmModal.vue'
import KpiCard from '../components/KpiCard.vue'
import StatusTag from '../components/StatusTag.vue'
import { formatUsd, formatMontoBs, formatFechaHoraUtc } from '../composables/useFormato'
import { mensajeError } from '../composables/useErrores'
import { aplicarMascaraTasa, bloquearNoDigitos, mascaraTasaDesdeNumero } from '../composables/useMascaras'
import { exportarCsv } from '../composables/useExportarCsv'
import { session, marcarCajaCerrada } from '../store/session'

// Si hay una caja de un día anterior sin cerrar, se cierra esa primero (es
// la más urgente); si no, se cierra la de hoy.
const cajaObjetivo = computed(() => session.cajasPendientes[0] ?? session.caja)

const ventas = ref([])
const unidadesHoy = ref(0)
const cargando = ref(true)
const error = ref('')
const filtros = reactive({ buscar: '', estado: '', documento: '' })

function normalizarTexto(valor) {
  return String(valor || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

const hayFiltrosActivos = computed(
  () => filtros.buscar.trim() !== '' || filtros.estado !== '' || filtros.documento !== ''
)

const ventasFiltradas = computed(() => {
  const q = normalizarTexto(filtros.buscar)
  return ventas.value.filter((v) => {
    if (filtros.estado && v.estado !== filtros.estado) return false
    if (filtros.documento) {
      const doc = v.tipo_documento === 'nota_entrega' ? 'nota_entrega' : 'factura'
      if (doc !== filtros.documento) return false
    }
    if (q) {
      const campos = [v.numero_control, v.numero_ticket, v.cliente_nombre, v.usuario_nombre]
      if (!campos.some((c) => normalizarTexto(c).includes(q))) return false
    }
    return true
  })
})

function limpiarFiltros() {
  filtros.buscar = ''
  filtros.estado = ''
  filtros.documento = ''
}
// Tasas registradas hoy en la BD (las mismas que imprime el reporte diario);
// si hoy no se registró ninguna, las vigentes de la sesión.
const tasasDelDia = reactive({ bcv: null, usdt: null })

async function cargarVentasDeHoy() {
  cargando.value = true
  error.value = ''
  try {
    const [listaVentas, totales, tasaHoy] = await Promise.all([
      window.api.ventas.listarHoy(),
      window.api.ventas.totalesProductosHoy(),
      window.api.tasas.obtenerHoy()
    ])
    ventas.value = listaVentas
    unidadesHoy.value = totales.unidades || 0
    tasasDelDia.bcv = tasaHoy?.valor_bcv ?? tasaHoy?.valor ?? session.tasa ?? null
    tasasDelDia.usdt = tasaHoy?.valor_usdt ?? session.tasaUsdt ?? null
  } catch (e) {
    error.value = e.message
  } finally {
    cargando.value = false
  }
}

// Los totales se calculan a partir de total_usd/total_bs tal cual quedaron
// guardados en cada venta (la tasa puede cambiar durante el día, por eso no
// se recalcula con session.tasa: cada venta ya congeló la tasa vigente en
// su momento).
// La tasa que aplicó a cada venta depende del método de cobro: BCV si pagó
// en bolívares, Binance si pagó en USDT. `tasa_valor` queda como respaldo
// para ventas registradas antes del modelo de doble tasa.
function tasaMostrada(v) {
  if (v.metodo_pago === 'usdt') return v.tasa_usdt ?? v.tasa_valor ?? 0
  return v.tasa_bcv ?? v.tasa_valor ?? 0
}

// Ambas tasas congeladas en la venta (para mostrarlas juntas en el detalle).
const tasaBcvMostrada = (v) => v.tasa_bcv ?? v.tasa_valor ?? 0

const ventasActivas = computed(() => ventas.value.filter((v) => v.estado === 'activa'))
const totalContadoUsd = computed(() => ventasActivas.value.reduce((s, v) => s + v.total_usd, 0))
const totalContadoBs = computed(() => ventasActivas.value.reduce((s, v) => s + v.total_bs, 0))

// Anular devuelve stock y saca la venta de los totales: solo administradores.
const puedeAnular = computed(() => puedeHacer('ventas.anular'))
// Borrado definitivo de facturas: exclusivo del Admin de Sistema (Super Admin).
const puedeEliminar = computed(() => puedeHacer('ventas.eliminar'))
const modalVer = reactive({
  abierto: false,
  cargando: false,
  venta: null,
  imprimiendo: false,
  errorImpresion: '',
  copias: 1,
  nuevoNumeroControl: '',
  pasoCopia: false,
  errorReemision: ''
})
// Subtotal sin IVA = suma de las líneas guardadas (igual que la factura).
const sumaItems = (campo) =>
  Math.round((modalVer.venta?.items ?? []).reduce((s, i) => s + (Number(i[campo]) || 0), 0) * 100) / 100

function cerrarModalVer() {
  modalVer.abierto = false
  modalVer.pasoCopia = false
  modalVer.errorReemision = ''
  modalVer.errorImpresion = ''
}

function controlDesdeTicket(venta) {
  if (venta?.numero_control) return venta.numero_control
  const m = String(venta?.numero_ticket || '').match(/(\d+)$/)
  if (m) return `00-${String(Number(m[1])).padStart(6, '0')}`
  return ''
}

async function verVenta(venta) {
  modalVer.abierto = true
  modalVer.cargando = true
  modalVer.venta = null
  modalVer.copias = venta.tipo_documento === 'factura' ? 2 : 1
  modalVer.errorImpresion = ''
  modalVer.nuevoNumeroControl = ''
  modalVer.controlInicial = ''
  modalVer.pasoCopia = false
  modalVer.errorReemision = ''
  try {
    modalVer.venta = await window.api.ventas.detalle(venta.id)
    if (modalVer.venta?.tipo_documento === 'factura') {
      const ctrl = controlDesdeTicket(modalVer.venta)
      modalVer.nuevoNumeroControl = ctrl
      modalVer.controlInicial = ctrl
    }
  } catch (e) {
    error.value = e.message
    modalVer.abierto = false
  } finally {
    modalVer.cargando = false
  }
}

// Reimprime el documento de una venta ya registrada (ej. cuando falló la
// impresora al vender y se corrigió el fallo después). Para facturas
// preimpresas imprime paso a paso (ORIGINAL → COPIA) y permite reemitir en
// otra hoja si la hoja física se dañó (cambiando el Nro. Control).
async function reimprimirVenta() {
  if (!modalVer.venta) return
  modalVer.imprimiendo = true
  modalVer.errorImpresion = ''
  modalVer.errorReemision = ''
  try {
    if (modalVer.venta.tipo_documento === 'factura') {
      const ctrlNuevo = String(modalVer.nuevoNumeroControl || '').trim()
      const ctrlActual = String(modalVer.controlInicial || '').trim()
      if (!modalVer.pasoCopia && ctrlNuevo !== '' && ctrlNuevo !== ctrlActual) {
        let nueva
        try {
          nueva = await window.api.ventas.reemitirFactura({
            ventaId: modalVer.venta.id,
            nuevoNumeroControl: ctrlNuevo,
            usuarioId: session.usuario?.id
          })
        } catch (e) {
          modalVer.errorReemision = mensajeError(e)
          return
        }
        modalVer.venta = await window.api.ventas.detalle(nueva.id)
        const ctrl = controlDesdeTicket(modalVer.venta)
        modalVer.nuevoNumeroControl = ctrl
        modalVer.controlInicial = ctrl
        await cargarVentasDeHoy()
      }

      if (!modalVer.pasoCopia) {
        const resultado = await window.api.impresora.imprimirVenta(modalVer.venta.id, 1, 'original')
        if (!resultado.ok) {
          modalVer.errorImpresion = resultado.error || 'Error desconocido'
          return
        }
        modalVer.pasoCopia = true
        return
      }

      const resultado = await window.api.impresora.imprimirVenta(modalVer.venta.id, 1, 'copia')
      if (!resultado.ok) {
        modalVer.errorImpresion = resultado.error || 'Error desconocido'
        return
      }
      modalVer.pasoCopia = false
      modalVer.abierto = false
      return
    }

    const resultado = await window.api.impresora.imprimirVenta(modalVer.venta.id, modalVer.copias)
    if (!resultado.ok) {
      modalVer.errorImpresion = resultado.error || 'Error desconocido'
    }
  } catch (e) {
    modalVer.errorImpresion = mensajeError(e) || 'No se pudo imprimir la factura'
  } finally {
    modalVer.imprimiendo = false
  }
}

// Flujo de anulación en dos pasos:
//   1. ConfirmModal pregunta si realmente se quiere anular.
//   2. BaseModal pide el motivo y ejecuta la anulación.
const confirmarAnular = reactive({ abierto: false, venta: null })
const modalAnular = reactive({ abierto: false, venta: null, motivo: '', guardando: false, error: '' })
const confirmarEliminar = reactive({ abierto: false, venta: null, eliminando: false, error: '' })
const modalControlPdf = reactive({
  abierto: false,
  venta: null,
  numeroControl: '',
  guardando: false,
  error: ''
})

async function descargarPdfVenta(ventaId) {
  error.value = ''
  const venta = ventas.value.find((v) => v.id === ventaId) || (modalVer.venta?.id === ventaId ? modalVer.venta : null)
  if (venta && venta.tipo_documento !== 'nota_entrega' && !String(venta.numero_control || '').trim()) {
    modalControlPdf.venta = venta
    modalControlPdf.numeroControl = controlDesdeTicket(venta)
    modalControlPdf.error = ''
    modalControlPdf.guardando = false
    modalControlPdf.abierto = true
    return
  }
  try {
    await window.api.impresora.descargarPdfVenta(ventaId)
  } catch (e) {
    error.value = mensajeError(e)
  }
}

async function confirmarControlYDescargarPdf() {
  if (!modalControlPdf.venta) return
  const ctrl = String(modalControlPdf.numeroControl || '').trim()
  if (!ctrl) {
    modalControlPdf.error = 'Indica un número de control antes de descargar el PDF.'
    return
  }
  modalControlPdf.guardando = true
  modalControlPdf.error = ''
  try {
    await window.api.ventas.asignarControl(modalControlPdf.venta.id, ctrl)
    const ventaId = modalControlPdf.venta.id
    modalControlPdf.abierto = false
    await cargarVentasDeHoy()
    await window.api.impresora.descargarPdfVenta(ventaId)
  } catch (e) {
    modalControlPdf.error = mensajeError(e)
  } finally {
    modalControlPdf.guardando = false
  }
}

function pedirEliminar(venta) {
  confirmarEliminar.abierto = true
  confirmarEliminar.venta = venta
  confirmarEliminar.error = ''
}

async function ejecutarEliminacion() {
  const venta = confirmarEliminar.venta
  if (!venta || confirmarEliminar.eliminando) return
  confirmarEliminar.eliminando = true
  confirmarEliminar.error = ''
  error.value = ''
  try {
    if (typeof window.api?.ventas?.eliminar !== 'function') {
      throw new Error('Reinicia la aplicación para cargar el canal de eliminación de facturas.')
    }
    await window.api.ventas.eliminar(venta.id)
    confirmarEliminar.abierto = false
    confirmarEliminar.venta = null
    await cargarVentasDeHoy()
  } catch (e) {
    confirmarEliminar.error = mensajeError(e)
  } finally {
    confirmarEliminar.eliminando = false
  }
}

function pedirAnular(venta) {
  confirmarAnular.abierto = true
  confirmarAnular.venta = venta
}

function abrirModalMotivo() {
  modalAnular.abierto = true
  modalAnular.venta = confirmarAnular.venta
  modalAnular.motivo = ''
  modalAnular.error = ''
  confirmarAnular.abierto = false
}

async function ejecutarAnulacion() {
  const venta = modalAnular.venta
  if (!venta) return

  if (!modalAnular.motivo.trim()) {
    modalAnular.error = 'Indica el motivo de la anulación.'
    return
  }

  modalAnular.guardando = true
  modalAnular.error = ''
  error.value = ''
  try {
    await window.api.ventas.anular(venta.id, modalAnular.motivo.trim(), session.usuario.id)
    modalAnular.abierto = false
    await cargarVentasDeHoy()
  } catch (e) {
    modalAnular.error = e.message
  } finally {
    modalAnular.guardando = false
  }
}

const modalCierre = reactive({
  abierto: false,
  cargando: false,
  resumen: null,
  tasaCierre: 0,
  tasaCierreUsdt: 0,
  error: '',
  guardando: false,
  imprimiendoReporte: false,
  errorImpresion: '',
  cajaCerrada: null
})

function formatearFecha(fechaHoraLocal) {
  if (!fechaHoraLocal) return ''
  const d = new Date(fechaHoraLocal.replace(' ', 'T'))
  return d.toLocaleString('es-VE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

async function abrirCierre() {
  const caja = cajaObjetivo.value
  if (!caja) return

  modalCierre.abierto = true
  modalCierre.cargando = true
  modalCierre.resumen = null
  modalCierre.error = ''
  modalCierre.errorImpresion = ''
  modalCierre.cajaCerrada = null
  modalCierre.tasaCierre = mascaraTasaDesdeNumero(session.tasa).texto
  modalCierre.tasaCierreUsdt = mascaraTasaDesdeNumero(session.tasaUsdt).texto
  try {
    modalCierre.resumen = await window.api.caja.resumenCierre(caja.id)
  } catch (e) {
    modalCierre.error = e.message
  } finally {
    modalCierre.cargando = false
  }
}

function cerrarModalCierre() {
  modalCierre.abierto = false
}

// Tasas de cierre con la misma máscara de monto de las tasas del día:
// solo dígitos, los dos últimos son los decimales ("18732" → "187,32").
function onTasaCierreInput(cual, event) {
  const { texto } = aplicarMascaraTasa(event.target.value)
  if (cual === 'bcv') modalCierre.tasaCierre = texto
  else modalCierre.tasaCierreUsdt = texto
  event.target.value = texto
}

const valorTasaCierre = (display) => Number(String(display ?? '').replace(',', '.'))

async function confirmarCierre() {
  const caja = cajaObjetivo.value
  if (!caja) return

  modalCierre.error = ''
  modalCierre.errorImpresion = ''
  const tasaBcv = valorTasaCierre(modalCierre.tasaCierre)
  const tasaUsdt = valorTasaCierre(modalCierre.tasaCierreUsdt)
  if (!Number.isFinite(tasaBcv) || tasaBcv <= 0) {
    modalCierre.error = 'La tasa de cierre BCV debe ser mayor a 0'
    return
  }
  if (!Number.isFinite(tasaUsdt) || tasaUsdt <= 0) {
    modalCierre.error = 'La tasa de cierre USDT debe ser mayor a 0'
    return
  }

  modalCierre.guardando = true
  try {
    await window.api.caja.cerrar({
      cajaId: caja.id,
      usuarioCierreId: session.usuario.id,
      tasaCierre: tasaBcv,
      tasaCierreUsdt: tasaUsdt
    })
    marcarCajaCerrada(caja.id)
    modalCierre.cajaCerrada = caja
  } catch (e) {
    modalCierre.error = e.message
    return
  } finally {
    modalCierre.guardando = false
  }

  // Caja cerrada: ahora se imprime el reporte Z del día.
  await imprimirReporteCierre(caja)
}

async function imprimirReporteCierre(caja) {
  modalCierre.imprimiendoReporte = true
  modalCierre.errorImpresion = ''
  try {
    const resultado = await window.api.impresora.imprimirReporteCierre(caja.id, session.usuario.nombre)
    if (!resultado.ok) {
      modalCierre.errorImpresion = resultado.error || 'No se pudo imprimir el reporte'
      return
    }
    modalCierre.abierto = false
  } catch (e) {
    modalCierre.errorImpresion = e.message || 'No se pudo imprimir el reporte'
  } finally {
    modalCierre.imprimiendoReporte = false
  }
}

const ETIQUETA_ESTADO = { activa: 'Activa', anulada: 'Anulada' }

const etiquetaDocumento = (v) => (v?.tipo_documento === 'nota_entrega' ? 'Nota de entrega' : 'Factura')

function exportarExcel() {
  const encabezados = ['Ticket', 'Nro. Control', 'Documento', 'Cliente', 'Usuario', 'Unidades', 'Total USD', 'Total Bs', 'IVA Bs', 'Tasa BCV (USD)', 'Fecha/hora', 'Estado']
  const filas = ventasFiltradas.value.map((v) => [
    v.numero_ticket,
    v.numero_control || '',
    etiquetaDocumento(v),
    v.cliente_nombre || 'Sin cliente',
    v.usuario_nombre || '',
    v.cantidad_unidades,
    v.total_usd.toFixed(2),
    v.total_bs.toFixed(2),
    Number(v.iva_bs || 0).toFixed(2),
    tasaBcvMostrada(v).toFixed(2),
    formatFechaHoraUtc(v.creado_en),
    ETIQUETA_ESTADO[v.estado] || v.estado
  ])

  // Fila final con los totales del día bajo sus columnas.
  filas.push([])
  filas.push(['', '', '', 'Totales hoy:', String(unidadesHoy.value)])
  filas.push(['', '', '', 'Tasa BCV (USD) del día:', Number(tasasDelDia.bcv || 0).toFixed(2)])

  const fecha = new Date().toISOString().slice(0, 10)
  exportarCsv(`ventas-del-dia-${fecha}.csv`, encabezados, filas)
}

onMounted(cargarVentasDeHoy)
alCambiar(['ventas', 'caja', 'tasas'], () => cargarVentasDeHoy().catch(() => {}))

</script>

<style scoped>
.copias-fila {
  display: flex;
  align-items: center;
  gap: 8px;
}

.copia-opcion {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 14px;
  border: 1px solid var(--border);
  border-radius: 8px;
  font-size: 12px;
  cursor: pointer;
}

.copia-opcion.activa {
  border-color: var(--primary);
  background: var(--primary-soft, #eef4ff);
  font-weight: 600;
}

.copia-opcion input {
  accent-color: var(--primary);
  margin: 0;
}

.reemision-box {
  margin-top: 12px;
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--surface-alt);
}
</style>
