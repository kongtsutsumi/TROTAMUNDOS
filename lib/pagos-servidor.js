// Vigencia de los planes y pagos de cada alumno, del lado del servidor.
//
// Filas:
//   membresia:<idAlumno>   → { start, end, payments: [...], base? }  (ver lib/vigencia.mjs)
//   pagos:ajustes          → { warnDays, monthlyFee }  (del administrador)
//   pagos:ajustes:<coach>  → lo mismo, de un coach adicional
//   pagos:inicial          → marca de que ya se dio la vigencia inicial (30/11/2026)
//
// El cálculo vive en lib/vigencia.mjs (cubierto por tests/vigencia.test.mjs).
import { kvGet, kvSet, kvList } from "./supabaseAdmin";
import { DEFAULT_WARN_DAYS, membresiaInicial, planBloqueado, bloqueoDesde, todayIn } from "./vigencia.mjs";
import { entradaDe } from "./equipo-servidor";
import { coachDeEntrada } from "./equipo.mjs";

export const CLAVE_MEMBRESIA = "membresia:";
export const claveDe = (id) => `${CLAVE_MEMBRESIA}${id}`;
const AJUSTES = "pagos:ajustes";
const MARCA_INICIAL = "pagos:inicial";

// bloquearVencidos: desde el lunes siguiente al vencimiento, el alumno no ve sus sesiones ni
// se le mandan al reloj (hasta que el coach registre su pago).
export const AJUSTES_POR_DEFECTO = { warnDays: DEFAULT_WARN_DAYS, monthlyFee: null, bloquearVencidos: true };

// Cada coach tiene sus ajustes (mensualidad, días de aviso). Los del administrador son los
// de siempre ("pagos:ajustes"); los de un coach adicional, "pagos:ajustes:<coachId>".
const claveAjustes = (coachId) => (coachId && coachId !== "admin" ? `${AJUSTES}:${coachId}` : AJUSTES);

export async function leerAjustes(coachId) {
  const a = (await kvGet(claveAjustes(coachId))) || {};
  return { ...AJUSTES_POR_DEFECTO, ...a };
}

export function limpiarAjustes(entrada, actuales) {
  const out = { ...actuales };
  if (entrada?.warnDays !== undefined) {
    const n = Number(entrada.warnDays);
    if (!Number.isInteger(n) || n < 0 || n > 30) throw new Error("El aviso debe ser entre 0 y 30 días.");
    out.warnDays = n;
  }
  if (entrada?.bloquearVencidos !== undefined) out.bloquearVencidos = entrada.bloquearVencidos === true;
  if (entrada?.monthlyFee !== undefined) {
    if (entrada.monthlyFee === "" || entrada.monthlyFee === null) out.monthlyFee = null;
    else {
      const n = Number(entrada.monthlyFee);
      if (!Number.isFinite(n) || n < 0 || n > 100000) throw new Error("La mensualidad no es válida.");
      out.monthlyFee = Math.round(n * 100) / 100;
    }
  }
  return out;
}

export async function guardarAjustes(ajustes, coachId) {
  return kvSet(claveAjustes(coachId), ajustes);
}

// Una sola vez: todos los alumnos que ya estaban registrados quedan con vigencia hasta el
// 30/11/2026, sin pago en su historial. Solo se crea para quien todavía no tiene membresía,
// así que repetirlo (dos pestañas abiertas a la vez) no pisa nada. Los alumnos que se creen
// después arrancan "Sin plan" hasta que el coach registre su primer pago.
export async function asegurarVigenciaInicial() {
  if (await kvGet(MARCA_INICIAL)) return;
  const roster = (await kvGet("roster")) || [];
  const existentes = new Set((await kvList(CLAVE_MEMBRESIA)).map((f) => f.key));
  for (const r of roster) {
    if (!r?.id || existentes.has(claveDe(r.id))) continue;
    await kvSet(claveDe(r.id), { ...membresiaInicial(), updatedAt: new Date().toISOString() });
  }
  await kvSet(MARCA_INICIAL, { aplicada: new Date().toISOString(), alumnos: roster.length });
}

export async function leerMembresia(id) {
  return (await kvGet(claveDe(id))) || null;
}

export async function leerTodas() {
  const filas = await kvList(CLAVE_MEMBRESIA);
  return Object.fromEntries(filas.map((f) => [f.key.slice(CLAVE_MEMBRESIA.length), f.value]));
}

export async function guardarMembresia(id, valor) {
  return kvSet(claveDe(id), { ...valor, updatedAt: new Date().toISOString() });
}

// ¿Este alumno tiene el plan bloqueado hoy por falta de pago? (según los ajustes de su coach)
export async function alumnoBloqueado(studentId, hoy = todayIn("America/Lima")) {
  try {
    const coach = coachDeEntrada(await entradaDe(studentId));
    const [ajustes, m] = await Promise.all([leerAjustes(coach), leerMembresia(studentId)]);
    return ajustes.bloquearVencidos !== false && planBloqueado(m, hoy);
  } catch (e) {
    return false; // si no se puede saber, no se bloquea
  }
}

// Desde qué fecha ya no se le mandan sesiones al reloj por plan vencido (null = sin límite).
// Las sesiones de esa fecha en adelante no se envían, y las que ya estaban en el reloj se
// retiran en el siguiente envío.
export async function fechaDeBloqueo(studentId) {
  try {
    const coach = coachDeEntrada(await entradaDe(studentId));
    const [ajustes, m] = await Promise.all([leerAjustes(coach), leerMembresia(studentId)]);
    return ajustes.bloquearVencidos !== false ? bloqueoDesde(m?.end) : null;
  } catch (e) {
    return null;
  }
}
