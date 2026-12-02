<template>
  <section>
    <div class="view-header">
      <div>
        <BackLink />
        <h1>Sistema</h1>
        <p>Información general de la instalación de Venta de Repuestos.</p>
      </div>
    </div>

    <div class="card" style="padding: 24px">
      <table>
        <tbody>
          <tr>
            <td>Versión del software</td>
            <td class="num">{{ version }}</td>
          </tr>
          <tr>
            <td>Modo del equipo</td>
            <td class="num">
              {{ config.modo === 'cliente' ? `Esclavo · servidor ${config.servidor}:${config.puerto}` : 'Principal (servidor)' }}
            </td>
          </tr>
          <tr>
            <td>Entorno</td>
            <td class="num">{{ modo }}</td>
          </tr>
        </tbody>
      </table>
    </div>

    <div class="card" style="padding: 24px; margin-top: 16px">
      <h2 class="titulo-tabla" style="padding: 0 0 12px">Correlativos de documentos</h2>
      <p class="muted" style="margin-bottom: 6px">
        Indica el número con el que saldrá el próximo documento (por ejemplo, para continuar el
        correlativo de tus facturas preimpresas del SENIAT). Cada documento emitido lo
        autoincrementa automáticamente.
      </p>
      <small class="correlativo-preview" style="margin-bottom: 16px">
        Ingresa solo el número entero, sin letras ni ceros a la izquierda (ej.: escribe <strong>1</strong> para emitir factura <strong>0000001</strong> o <strong>45</strong> para <strong>0000045</strong>; en notas de entrega el prefijo <strong>NE-</strong> se agrega solo).
      </small>

      <div class="correlativos-grid">
        <div class="login-field">
          <label class="field-label" for="corr-factura">Próxima factura</label>
          <input
            id="corr-factura"
            v-model="correlativos.factura"
            class="input"
            type="number"
            min="1"
            step="1"
            inputmode="numeric"
            :disabled="cargandoCorrelativos || guardandoCorrelativos"
            @input="guardadoCorrelativos = false"
          />
          <small class="correlativo-preview">
            Saldrá como: <strong>{{ previewFormato(correlativos.factura, '', 7) }}</strong> · Control: <strong>{{ previewControl(correlativos.factura) }}</strong>
          </small>
        </div>

        <div class="login-field">
          <label class="field-label" for="corr-nota">Próxima nota de entrega</label>
          <input
            id="corr-nota"
            v-model="correlativos.nota_entrega"
            class="input"
            type="number"
            min="1"
            step="1"
            inputmode="numeric"
            :disabled="cargandoCorrelativos || guardandoCorrelativos"
            @input="guardadoCorrelativos = false"
          />
          <small class="correlativo-preview">
            Saldrá como: <strong>{{ previewFormato(correlativos.nota_entrega, 'NE-') }}</strong>
          </small>
        </div>

        <div class="login-field">
          <label class="field-label" for="corr-presupuesto">Próximo presupuesto</label>
          <input
            id="corr-presupuesto"
            v-model="correlativos.presupuesto"
            class="input"
            type="number"
            min="1"
            step="1"
            inputmode="numeric"
            :disabled="cargandoCorrelativos || guardandoCorrelativos"
            @input="guardadoCorrelativos = false"
          />
          <small class="correlativo-preview">
            Saldrá como: <strong>{{ previewFormato(correlativos.presupuesto) }}</strong>
          </small>
        </div>
      </div>

      <div style="display: flex; gap: 10px; margin-top: 18px; align-items: center">
        <button
          class="btn btn-primary"
          :disabled="guardandoCorrelativos || cargandoCorrelativos"
          @click="guardarCorrelativos"
        >
          {{ guardandoCorrelativos ? 'Guardando…' : 'Guardar correlativos' }}
        </button>
        <span
          v-if="guardadoCorrelativos"
          style="color: var(--success); font-size: 12px"
        >
          Correlativos guardados correctamente.
        </span>
      </div>
      <p v-if="errorCorrelativos" class="warning-box" style="margin-top: 14px">
        {{ errorCorrelativos }}
      </p>
    </div>

    <div class="card" style="padding: 24px; margin-top: 16px">
      <h2 class="titulo-tabla" style="padding: 0 0 12px">Conexión en red local</h2>
      <p class="muted" style="margin-bottom: 16px">
        Elige si esta PC es la <strong>Principal</strong> (tiene la base de datos y atiende a las demás)
        o una <strong>Esclava</strong> (se conecta a la principal por la red de la oficina).
        Cambiar el modo reinicia la aplicación.
      </p>

      <div class="modo-selector">
        <label class="modo-opcion" :class="{ activa: form.modo === 'servidor' }">
          <input v-model="form.modo" type="radio" value="servidor" />
          <span>
            <strong>Principal (servidor)</strong>
            <small>Guarda la base de datos y atiende a las PCs esclavas en el puerto {{ form.puerto }}.</small>
          </span>
        </label>
        <label class="modo-opcion" :class="{ activa: form.modo === 'cliente' }">
          <input v-model="form.modo" type="radio" value="cliente" />
          <span>
            <strong>Esclavo</strong>
            <small>Todo pasa por la red a la PC principal; imprime en la impresora de esta PC.</small>
          </span>
        </label>
      </div>

      <div v-if="form.modo === 'cliente'" class="login-field" style="margin-top: 14px; max-width: 340px">
        <label class="field-label">IP del servidor (PC principal)</label>
        <input v-model="form.servidor" class="input" placeholder="Ej. 192.168.1.10" />
      </div>
      <div class="login-field" style="margin-top: 14px; max-width: 160px">
        <label class="field-label">Puerto</label>
        <input v-model="form.puerto" class="input" inputmode="numeric" placeholder="8530" />
      </div>

      <div style="display: flex; gap: 10px; margin-top: 18px; align-items: center">
        <button class="btn btn-primary" :disabled="guardando" @click="guardar">
          {{ guardando ? 'Guardando…' : 'Guardar y reiniciar' }}
        </button>
        <button v-if="form.modo === 'cliente'" class="btn btn-outline" :disabled="probando" @click="probar">
          {{ probando ? 'Probando…' : 'Probar conexión' }}
        </button>
        <span
          v-if="resultadoPrueba"
          :style="{ color: resultadoPrueba.ok ? 'var(--success)' : 'var(--danger)', fontSize: '12px' }"
        >
          {{ resultadoPrueba.mensaje }}
        </span>
      </div>
      <p v-if="error" class="warning-box" style="margin-top: 14px">{{ error }}</p>
    </div>
  </section>
</template>

<script setup>
import { onMounted, reactive, ref } from 'vue'
import BackLink from '../components/BackLink.vue'
import { mensajeError } from '../composables/useErrores'
import { alCambiar } from '../composables/useEventos'

const version = ref('...')
const modo = import.meta.env.MODE ?? 'production'
const config = reactive({ modo: 'servidor', servidor: null, puerto: 8530 })
const form = reactive({ modo: 'servidor', servidor: '', puerto: 8530 })
const guardando = ref(false)
const probando = ref(false)
const resultadoPrueba = ref(null)
const error = ref('')

const correlativos = reactive({ factura: '', nota_entrega: '', presupuesto: '' })
const cargandoCorrelativos = ref(false)
const guardandoCorrelativos = ref(false)
const guardadoCorrelativos = ref(false)
const errorCorrelativos = ref('')

function previewFormato(valor, prefijo = '', digitos = 4) {
  const n = Number(valor)
  if (!Number.isInteger(n) || n < 1) return '—'
  return prefijo + String(n).padStart(digitos, '0')
}

function previewControl(valor) {
  const n = Number(valor)
  if (!Number.isInteger(n) || n < 1) return '—'
  return `00-${String(n).padStart(6, '0')}`
}

async function cargarCorrelativos() {
  cargandoCorrelativos.value = true
  try {
    const datos = await window.api.configuracion.obtenerCorrelativos()
    correlativos.factura = datos.factura
    correlativos.nota_entrega = datos.nota_entrega
    correlativos.presupuesto = datos.presupuesto
    errorCorrelativos.value = ''
  } catch (e) {
    errorCorrelativos.value = mensajeError(e)
  } finally {
    cargandoCorrelativos.value = false
  }
}

async function guardarCorrelativos() {
  errorCorrelativos.value = ''
  guardadoCorrelativos.value = false
  guardandoCorrelativos.value = true
  try {
    const datos = await window.api.configuracion.guardarCorrelativos({
      factura: correlativos.factura === '' ? '' : Number(correlativos.factura),
      nota_entrega: correlativos.nota_entrega === '' ? '' : Number(correlativos.nota_entrega),
      presupuesto: correlativos.presupuesto === '' ? '' : Number(correlativos.presupuesto)
    })
    correlativos.factura = datos.factura
    correlativos.nota_entrega = datos.nota_entrega
    correlativos.presupuesto = datos.presupuesto
    guardadoCorrelativos.value = true
  } catch (e) {
    errorCorrelativos.value = mensajeError(e)
  } finally {
    guardandoCorrelativos.value = false
  }
}

onMounted(async () => {
  version.value = await window.api.sistema.version()
  const cfg = await window.api.appConfig.obtener()
  Object.assign(config, cfg)
  form.modo = cfg.modo
  form.servidor = cfg.servidor ?? ''
  form.puerto = cfg.puerto
  await cargarCorrelativos()
})

alCambiar(['ventas', 'config', 'todo'], () => {
  if (!guardandoCorrelativos.value) cargarCorrelativos()
})

async function probar() {
  probando.value = true
  resultadoPrueba.value = null
  try {
    const datos = await window.api.appConfig.probar({ servidor: form.servidor, puerto: Number(form.puerto) })
    resultadoPrueba.value = { ok: true, mensaje: `Conectado al servidor (v${datos.version}).` }
  } catch (e) {
    resultadoPrueba.value = { ok: false, mensaje: mensajeError(e) }
  } finally {
    probando.value = false
  }
}

async function guardar() {
  error.value = ''
  guardando.value = true
  try {
    await window.api.appConfig.guardar({
      modo: form.modo,
      servidor: form.modo === 'cliente' ? form.servidor.trim() : null,
      puerto: Number(form.puerto)
    })
    await window.api.appConfig.reiniciar()
  } catch (e) {
    error.value = mensajeError(e)
    guardando.value = false
  }
}
</script>

<style scoped>
.modo-selector {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}
.modo-opcion {
  display: flex;
  gap: 10px;
  align-items: flex-start;
  padding: 12px 14px;
  border: 1px solid var(--border);
  border-radius: 10px;
  cursor: pointer;
  background: var(--surface);
}
.modo-opcion.activa {
  border-color: var(--accent);
  background: var(--accent-light);
}
.modo-opcion input {
  margin-top: 3px;
}
.modo-opcion span {
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.modo-opcion small {
  color: var(--text-secondary);
  font-size: 11.5px;
}
.correlativos-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
}
.correlativo-preview {
  display: block;
  margin-top: 6px;
  font-size: 12px;
  color: var(--text-secondary);
}
.correlativo-preview strong {
  color: var(--text-primary);
}
@media (max-width: 700px) {
  .modo-selector,
  .correlativos-grid { grid-template-columns: 1fr; }
}
</style>
