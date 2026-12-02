<template>
  <section>
    <div class="view-header">
      <div>
        <RouterLink to="/configuracion" class="back-link">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M15 5l-7 7 7 7" />
          </svg>
          Operaciones
        </RouterLink>
        <h1>Presupuestos</h1>
        <p>Gestión y consulta de presupuestos emitidos.</p>
      </div>
    </div>

    <p v-if="error" class="warning-box">{{ error }}</p>

    <div class="card" style="padding: 14px 16px; margin-bottom: 16px">
      <div class="filters" style="align-items: flex-end; flex-wrap: wrap">
        <div class="login-field" style="margin-bottom: 0; min-width: 130px">
          <label class="field-label" for="filtro-codigo">Código</label>
          <input
            id="filtro-codigo"
            v-model="filtros.codigo"
            class="input"
            type="text"
            placeholder="Ej. 0009"
            @keyup.enter="cargarPresupuestos"
          />
        </div>
        <div class="login-field" style="margin-bottom: 0; flex: 1; min-width: 200px">
          <label class="field-label" for="filtro-cliente">Cliente</label>
          <input
            id="filtro-cliente"
            v-model="filtros.cliente"
            class="input"
            type="text"
            placeholder="Nombre o RIF/CI…"
            @keyup.enter="cargarPresupuestos"
          />
        </div>
        <div class="login-field" style="margin-bottom: 0">
          <label class="field-label" for="filtro-desde">Desde</label>
          <input id="filtro-desde" v-model="filtros.desde" class="input" type="date" @change="cargarPresupuestos" />
        </div>
        <div class="login-field" style="margin-bottom: 0">
          <label class="field-label" for="filtro-hasta">Hasta</label>
          <input id="filtro-hasta" v-model="filtros.hasta" class="input" type="date" @change="cargarPresupuestos" />
        </div>
        <div class="login-field" style="margin-bottom: 0; min-width: 150px">
          <label class="field-label" for="filtro-estatus">Estatus</label>
          <select id="filtro-estatus" v-model="filtros.estatus" class="input" @change="cargarPresupuestos">
            <option value="">Todos</option>
            <option value="pendiente">Pendiente</option>
            <option value="aprobado">Aprobado</option>
            <option value="rechazado">Rechazado</option>
          </select>
        </div>
        <button class="btn btn-primary" type="button" @click="cargarPresupuestos">Aplicar filtros</button>
        <button class="btn btn-outline" type="button" @click="limpiarFiltros">Limpiar filtros</button>
      </div>
    </div>

    <div class="card">
      <table>
        <thead>
          <tr>
            <th>Código</th>
            <th>Cliente</th>
            <th>Tipo de compra</th>
            <th>Fecha</th>
            <th class="num">Total USD</th>
            <th class="num">Total Bs</th>
            <th>Estatus</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="p in presupuestos" :key="p.id">
            <td class="num">{{ p.codigo }}</td>
            <td>{{ p.cliente_nombre || '—' }}</td>
            <td>{{ p.tipo_compra === 'credito' ? 'Crédito' : 'Contado' }}</td>
            <td>{{ p.fecha }}</td>
            <td class="num">{{ formatUsd(p.total_usd) }}</td>
            <td class="num muted">{{ formatMontoBs(p.total_bs) }}</td>
            <td>
              <span class="tag" :class="claseEstatus(p.estatus)">
                {{ etiquetaEstatus(p.estatus) }}
              </span>
            </td>
            <td style="white-space: nowrap">
              <button class="icon-btn" title="Ver presupuesto" @click="verPresupuesto(p.id)">👁</button>
              <button class="icon-btn" title="Imprimir" @click="imprimirPresupuesto(p.id)">🖨</button>
              <button class="icon-btn" title="Descargar PDF" @click="descargarPdf(p.id)">📄</button>
              <button
                v-if="p.estatus !== 'aprobado'"
                class="icon-btn"
                title="Marcar aprobado"
                @click="cambiarEstatus(p.id, 'aprobado')"
              >
                ✓
              </button>
              <button
                v-if="p.estatus !== 'rechazado'"
                class="icon-btn icon-btn-danger"
                title="Marcar rechazado"
                @click="cambiarEstatus(p.id, 'rechazado')"
              >
                ✕
              </button>
            </td>
          </tr>
          <tr v-if="!cargando && presupuestos.length === 0">
            <td colspan="8" class="muted">No hay presupuestos que coincidan con los filtros.</td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- Modal Ver Presupuesto -->
    <BaseModal v-if="modalVer.abierto" :title="`Presupuesto #${modalVer.data?.codigo || ''}`" extra-wide @close="modalVer.abierto = false">
      <div v-if="modalVer.data">
        <div style="display: flex; justify-content: space-between; margin-bottom: 12px">
          <div>
            <div><strong>Cliente:</strong> {{ modalVer.data.cliente_nombre }}</div>
            <div v-if="modalVer.data.cliente_documento" class="muted">RIF/CI: {{ modalVer.data.cliente_documento }}</div>
            <div v-if="modalVer.data.cliente_direccion" class="muted">Dir: {{ modalVer.data.cliente_direccion }}</div>
          </div>
          <div style="text-align: right">
            <div><strong>Fecha:</strong> {{ modalVer.data.fecha }}</div>
            <div><strong>Tipo:</strong> {{ modalVer.data.tipo_compra === 'credito' ? 'Crédito' : 'Contado' }}</div>
            <span class="tag" :class="claseEstatus(modalVer.data.estatus)">{{ etiquetaEstatus(modalVer.data.estatus) }}</span>
          </div>
        </div>

        <table>
          <thead>
            <tr>
              <th>Cant.</th>
              <th>Unid.</th>
              <th>Descripción</th>
              <th>Marca</th>
              <th style="text-align: center">P.U. ({{ modalVer.data.moneda === 'bs' ? 'Bs' : '$' }})</th>
              <th style="text-align: center">Total ({{ modalVer.data.moneda === 'bs' ? 'Bs' : '$' }})</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="it in modalVer.data.items" :key="it.id">
              <td class="num">{{ it.cantidad }}</td>
              <td>{{ it.unidad }}</td>
              <td>{{ it.descripcion }}</td>
              <td>{{ it.marca || '—' }}</td>
              <td class="num">{{ modalVer.data.moneda === 'bs' ? formatMontoBs(it.precio_unitario_bs) : formatUsd(it.precio_unitario_usd) }}</td>
              <td class="num">{{ modalVer.data.moneda === 'bs' ? formatMontoBs(it.subtotal_bs) : formatUsd(it.subtotal_usd) }}</td>
            </tr>
          </tbody>
        </table>

        <div class="ticket" style="margin-top: 12px">
          <div class="line">
            <span>Subtotal</span>
            <span>{{ modalVer.data.moneda === 'bs' ? formatMontoBs(modalVer.data.subtotal_bs) : formatUsd(modalVer.data.subtotal_usd) }}</span>
          </div>
          <div v-if="Number(modalVer.data.iva_porcentaje) > 0" class="line">
            <span>IVA ({{ modalVer.data.iva_porcentaje }}%)</span>
            <span>{{ modalVer.data.moneda === 'bs' ? formatMontoBs(modalVer.data.iva_bs) : formatUsd(modalVer.data.iva_usd) }}</span>
          </div>
          <div class="line">
            <strong>Total</strong>
            <strong v-if="modalVer.data.moneda === 'bs'">{{ formatMontoBs(modalVer.data.total_bs) }} · {{ formatUsd(modalVer.data.total_usd) }}</strong>
            <strong v-else>{{ formatUsd(modalVer.data.total_usd) }} · {{ formatMontoBs(modalVer.data.total_bs) }}</strong>
          </div>
        </div>
      </div>
      <template #footer>
        <button class="btn btn-outline" type="button" @click="descargarPdf(modalVer.data.id)">Descargar PDF</button>
        <button class="btn btn-outline" type="button" @click="imprimirPresupuesto(modalVer.data.id)">Imprimir</button>
        <button class="btn btn-primary" type="button" @click="modalVer.abierto = false">Cerrar</button>
      </template>
    </BaseModal>
  </section>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import BaseModal from '../components/BaseModal.vue'
import ClienteCombobox from '../components/ClienteCombobox.vue'
import ProductoCombobox from '../components/ProductoCombobox.vue'
import PriceCard from '../components/PriceCard.vue'
import { formatMontoBs, formatUsd } from '../composables/useFormato'

const presupuestos = ref([])
const clientes = ref([])
const productos = ref([])
const tasaBcv = ref(0)
const cargando = ref(false)
const error = ref('')
const itemActivoIdx = ref(0)

const filtros = reactive({
  codigo: '',
  cliente: '',
  desde: '',
  hasta: '',
  estatus: ''
})

const modalCrear = reactive({
  abierto: false,
  guardando: false,
  error: ''
})

const modalVer = reactive({
  abierto: false,
  data: null
})

const form = reactive({
  cliente_id: null,
  cliente_nombre: '',
  cliente_documento: '',
  cliente_direccion: '',
  cliente_telefono: '',
  tipo_compra: 'contado',
  fecha: new Date().toISOString().slice(0, 10),
  observaciones: '',
  solicitado_por: '',
  aprobado_por: '',
  items: [{ cantidad: 1, unidad: 'UND', descripcion: '', marca: '', precio_unitario_usd: 0 }]
})

const ETIQUETAS_ESTATUS = {
  pendiente: 'Pendiente',
  aprobado: 'Aprobado',
  rechazado: 'Rechazado'
}

const CLASES_ESTATUS = {
  pendiente: 'tag-parcial',
  aprobado: 'tag-activa',
  rechazado: 'tag-anulada'
}

function etiquetaEstatus(estatus) {
  return ETIQUETAS_ESTATUS[estatus] ?? estatus
}

function claseEstatus(estatus) {
  return CLASES_ESTATUS[estatus] ?? ''
}

const resumenCrear = computed(() => {
  const subtotalUsd = form.items.reduce(
    (acc, it) => acc + (Number(it.cantidad) || 0) * (Number(it.precio_unitario_usd) || 0),
    0
  )
  const ivaUsd = subtotalUsd * 0.16
  const totalUsd = subtotalUsd + ivaUsd
  const totalBs = totalUsd * (tasaBcv.value || 0)
  return { subtotalUsd, ivaUsd, totalUsd, totalBs }
})

async function cargarPresupuestos() {
  cargando.value = true
  error.value = ''
  try {
    presupuestos.value = await window.api.presupuestos.listar({ ...filtros })
  } catch (e) {
    error.value = e?.message || 'No se pudieron cargar los presupuestos.'
  } finally {
    cargando.value = false
  }
}

function limpiarFiltros() {
  filtros.codigo = ''
  filtros.cliente = ''
  filtros.desde = ''
  filtros.hasta = ''
  filtros.estatus = ''
  cargarPresupuestos()
}

function abrirCrear() {
  modalCrear.error = ''
  form.cliente_id = null
  form.cliente_nombre = ''
  form.cliente_documento = ''
  form.cliente_direccion = ''
  form.cliente_telefono = ''
  form.tipo_compra = 'contado'
  form.fecha = new Date().toISOString().slice(0, 10)
  form.observaciones = ''
  form.solicitado_por = ''
  form.aprobado_por = ''
  form.items = []
  itemActivoIdx.value = 0
  modalCrear.abierto = true
}

const itemActivo = computed(() => form.items[itemActivoIdx.value] || null)
const productoActivo = computed(() => {
  if (!itemActivo.value?.producto_id) return null
  return productos.value.find((p) => p.id === itemActivo.value.producto_id) || null
})
const preciosProductoActivo = computed(() => productoActivo.value?.precios || [])

function agregarProductoAlPresupuesto(producto) {
  const existenteIdx = form.items.findIndex((i) => i.producto_id === producto.id)
  if (existenteIdx >= 0) {
    form.items[existenteIdx].cantidad += 1
    itemActivoIdx.value = existenteIdx
    return
  }
  const primerPrecio = producto.precios?.[0] || null
  form.items.push({
    producto_id: producto.id,
    precio_id: primerPrecio?.id || null,
    precio_nombre: primerPrecio?.tipo_nombre || primerPrecio?.nombre || '',
    cantidad: 1,
    unidad: producto.unidad_medida || 'UND',
    descripcion: producto.nombre,
    marca: producto.marca || '',
    precio_unitario_usd: Number(primerPrecio?.valor_usd ?? 0)
  })
  itemActivoIdx.value = form.items.length - 1
}

function asignarPrecioAItem(precio) {
  if (!itemActivo.value) return
  itemActivo.value.precio_id = precio.id
  itemActivo.value.precio_nombre = precio.tipo_nombre || precio.nombre || ''
  itemActivo.value.precio_unitario_usd = Number(precio.valor_usd ?? 0)
}

function onSelectCliente() {
  const c = clientes.value.find((x) => x.id === form.cliente_id)
  if (!c) return
  form.cliente_nombre = c.nombre || ''
  form.cliente_documento = c.numero_documento || ''
  form.cliente_direccion = c.direccion || ''
  form.cliente_telefono = c.telefono || ''
}

function agregarItem() {
  form.items.push({ cantidad: 1, unidad: 'UND', descripcion: '', marca: '', precio_unitario_usd: 0 })
}

function quitarItem(idx) {
  form.items.splice(idx, 1)
}

async function guardarPresupuesto() {
  modalCrear.error = ''
  modalCrear.guardando = true
  try {
    await window.api.presupuestos.crear({
      ...form,
      tasa_bcv: tasaBcv.value,
      iva_porcentaje: 16,
      items: form.items.map((it) => ({ ...it }))
    })
    modalCrear.abierto = false
    await cargarPresupuestos()
  } catch (e) {
    modalCrear.error = e?.message || 'Error al guardar el presupuesto.'
  } finally {
    modalCrear.guardando = false
  }
}

async function verPresupuesto(id) {
  try {
    modalVer.data = await window.api.presupuestos.buscarPorId(id)
    modalVer.abierto = true
  } catch (e) {
    error.value = e?.message || 'No se pudo cargar el presupuesto.'
  }
}

async function cambiarEstatus(id, estatus) {
  try {
    await window.api.presupuestos.actualizarEstatus(id, estatus)
    await cargarPresupuestos()
  } catch (e) {
    error.value = e?.message || 'No se pudo actualizar el estatus.'
  }
}

async function imprimirPresupuesto(id) {
  error.value = ''
  try {
    await window.api.presupuestos.imprimir(id)
  } catch (e) {
    error.value = e?.message || 'No se pudo imprimir el presupuesto.'
  }
}

async function descargarPdf(id) {
  error.value = ''
  try {
    await window.api.presupuestos.descargarPdf(id)
  } catch (e) {
    error.value = e?.message || 'No se pudo descargar el PDF.'
  }
}

onMounted(async () => {
  try {
    const masAntigua = await window.api.ventas.fechaMasAntigua?.()
    if (masAntigua) filtros.desde = masAntigua
  } catch { /* sin fecha inicial */ }
  await Promise.all([
    cargarPresupuestos(),
    window.api.clientes.listar().then((r) => (clientes.value = r)).catch(() => {}),
    window.api.productos.listar().then((r) => (productos.value = r)).catch(() => {}),
    window.api.tasas.obtenerUltima().then((t) => (tasaBcv.value = Number(t?.valor_bcv ?? t?.valor ?? 0))).catch(() => {})
  ])
})
</script>
