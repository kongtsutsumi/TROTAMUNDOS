// Pruebas de lo que cambia solo al editar un día en el panel del coach. Cómo correrlas: npm test
import * as E from "../lib/plan-engine.mjs";

let passed = 0, failed = 0;
const failures = [];
function check(name, condition, detail) {
  if (condition) passed++;
  else { failed++; failures.push(`${name}${detail ? ` — ${detail}` : ""}`); }
}
const P = E.computeTrainingPaces(50);
const paces = { ...P, long: P.long ?? P.E };

console.log("▸ Run/Walk: repeticiones y trote a elección del coach");
{
  const d = { paceKey: "E", runWalk: true, km: 8, easyPace: P.E, targetPace: P.E, type: "Run/Walk" };
  const auto = E.getRunWalkPlan(d);
  check("Auto: como antes", auto.reps >= 2 && auto.walkMin === 1, JSON.stringify(auto));
  const fijo = { ...d, rwReps: 5, rwTroteMin: 8 };
  const p = E.getRunWalkPlan(fijo);
  check("Fijado: 5 x (8' + 1')", p.reps === 5 && p.blockMin === 8 && p.walkMin === 1 && p.accumulatedMin === 45, JSON.stringify(p));
  check("Km con el ritmo suave", E.kmDeRunWalk(fijo) === E.r1(45 / P.E), String(E.kmDeRunWalk(fijo)));
  const soloReps = E.getRunWalkPlan({ ...d, rwReps: 4 });
  check("Solo repeticiones: el trote sale de la duración", soloReps.reps === 4 && soloReps.blockMin >= 10, JSON.stringify(soloReps));
  const soloTrote = E.getRunWalkPlan({ ...d, rwTroteMin: 10 });
  check("Solo trote: las repeticiones salen de la duración", soloTrote.blockMin === 10 && soloTrote.reps >= 3, JSON.stringify(soloTrote));
  const segs = E.buildLiveSegments(fijo, P.E);
  check("Al reloj: 5 trotes de 8' y caminatas de 1'", segs.filter((s) => /^Trote/.test(s.label)).length === 5 && segs.every((s) => !/^Trote/.test(s.label) || s.target === 8), JSON.stringify(segs.map((s) => [s.label, s.target])));
  const etapa = E.conEtapaEditada({ paceKey: "E", runWalk: true, stageLabel: "Etapa 2", stageReps: 6, stageRun: 3, stageWalk: 1, km: 2.5 }, { reps: 8 });
  check("Por etapas: cambia repeticiones, duración y km", etapa.stageReps === 8 && etapa.stageTotalMin === 5 + 8 * 3 + 7 + 5 && etapa.km === 4, JSON.stringify(etapa));
}

console.log("▸ Cambiar intervalos por un Easy en Run/Walk");
{
  const intervalos = { paceKey: "I", type: "Intervalos (I)", km: 10, easyPace: P.E, targetPace: P.I, repsOverride: 6, distOverride: 1 };
  const easy = E.ajustarDiaEditado(intervalos, { ...intervalos, paceKey: "E" }, paces);
  check("El ritmo pasa al suave", easy.targetPace === P.E, `${easy.targetPace} vs ${P.E}`);
  check("Se limpian los ajustes de los intervalos", easy.repsOverride == null && easy.distOverride == null);
  check("Título automático: Easy", easy.type === "Easy", easy.type);
  const rw = E.ajustarDiaEditado(easy, { ...easy, runWalk: true }, paces);
  check("Run/Walk: título automático", rw.type === "Run/Walk", rw.type);
  check("Barras del trote al ritmo suave aunque el día viejo tenga otro ritmo", E.ritmoSuaveDe({ paceKey: "E", easyPace: P.E, targetPace: P.I }) === P.E);
  check("Run/Walk con ritmo de intervalos guardado: la duración sale del ritmo suave", E.getRunWalkTotalMin({ paceKey: "E", km: 8, easyPace: P.E, targetPace: P.I }) === Math.round(8 * P.E));
}

console.log("▸ Títulos que se actualizan solos");
{
  const d = { paceKey: "E", type: "Easy", km: 8, easyPace: P.E };
  check("Easy → strides", E.ajustarDiaEditado(d, { ...d, strides: true }, paces).type === "Easy + strides");
  check("Easy → Fondo", E.ajustarDiaEditado(d, { ...d, paceKey: "long" }, paces).type === "Fondo continuo");
  check("Fondo continuo → progresivo", E.ajustarDiaEditado({ paceKey: "long", type: "Fondo continuo" }, { paceKey: "long", type: "Fondo continuo", longProgressive: true }, paces).type === "Fondo progresivo");
  check("Lunes de recuperación", E.ajustarDiaEditado({ paceKey: "I", type: "Intervalos (I)" }, { paceKey: "E", type: "Intervalos (I)" }, paces, { isMondayRecovery: true }).type === "Recuperación");
  const propio = { paceKey: "I", type: "Test 5K", km: 10 };
  check("Un título propio no se toca", E.ajustarDiaEditado(propio, { ...propio, paceKey: "T" }, paces).type === "Test 5K");
  check("Si el coach escribe el título, queda el suyo", E.ajustarDiaEditado(d, { ...d, type: "Rodaje con amigos" }, paces).type === "Rodaje con amigos");
  check("A descanso", E.ajustarDiaEditado(d, { ...d, paceKey: "" }, paces).type === "Descanso");
}

console.log(`\n${passed} pruebas OK, ${failed} fallidas.`);
if (failed) { for (const f of failures) console.log(`  ✗ ${f}`); process.exit(1); }
