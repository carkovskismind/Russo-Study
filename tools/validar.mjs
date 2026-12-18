// Revisa que los mazos estén bien escritos antes de publicarlos.
// Uso: node tools/validar.mjs
import { readFileSync, existsSync, readdirSync } from "node:fs";

const errores = [];
const avisos = [];
const VOCAL = /[аеёиоуыэюяАЕЁИОУЫЭЮЯ]/;
const LATINA = /[A-Za-z]/;

let manifest;
try {
  manifest = JSON.parse(readFileSync("data/mazos.json", "utf8"));
} catch (e) {
  console.error("data/mazos.json no es JSON válido:", e.message);
  process.exit(1);
}

const ids = new Set();
const bloques = new Map(); // mazo → Set de bloques con tarjetas núcleo
const palabras = new Map();
let total = 0;

for (const archivo of manifest.mazos || []) {
  const ruta = `data/${archivo}`;
  if (!existsSync(ruta)) { errores.push(`${archivo}: no existe`); continue; }
  let mazo;
  try {
    mazo = JSON.parse(readFileSync(ruta, "utf8"));
  } catch (e) {
    errores.push(`${archivo}: JSON inválido (${e.message})`);
    continue;
  }
  if (!mazo.id) errores.push(`${archivo}: falta "id"`);
  if (ids.has(mazo.id)) errores.push(`${archivo}: el id "${mazo.id}" está repetido`);
  ids.add(mazo.id);
  if (!mazo.titulo) errores.push(`${archivo}: falta "titulo"`);
  if (!Array.isArray(mazo.tarjetas)) { errores.push(`${archivo}: falta la lista "tarjetas"`); continue; }

  mazo.tarjetas.forEach((t, i) => {
    const donde = `${archivo} tarjeta ${i + 1}`;
    total++;
    if (t.pregunta !== undefined) {
      if (!t.respuesta) errores.push(`${donde}: tiene "pregunta" pero no "respuesta"`);
      return;
    }
    if (!t.ru || !t.es) { errores.push(`${donde}: necesita "ru" y "es"`); return; }
    // 4.2.0: "bloque" (pedazo del mazo en la Ruta) y "extra" (no sale sola como nueva)
    if (t.bloque !== undefined && (typeof t.bloque !== "string" || !t.bloque)) errores.push(`${donde}: "bloque" debe ser un texto`);
    if (t.extra !== undefined && typeof t.extra !== "boolean") errores.push(`${donde}: "extra" debe ser true o false`);
    if (t.bloque && !t.extra) {
      if (!bloques.has(mazo.id)) bloques.set(mazo.id, new Set());
      bloques.get(mazo.id).add(t.bloque);
    }
    if (archivo.startsWith("vocabulario/") && !t.fonetica) avisos.push(`${donde}: "${t.ru}" no tiene "fonetica"`);
    if (!t.pista) avisos.push(`${donde}: "${t.ru}" no tiene "pista"`);
    if (LATINA.test(t.ru)) errores.push(`${donde}: "${t.ru}" tiene letras latinas mezcladas`);
    [...t.ru].forEach((ch, j, arr) => {
      if (ch === "́" && !VOCAL.test(arr[j - 1] || "")) {
        errores.push(`${donde}: el acento de "${t.ru}" no está sobre una vocal`);
      }
    });
    const clave = t.ru.replace(/́/g, "").toLowerCase();
    if (t.id) return;
    if (palabras.has(clave)) avisos.push(`"${t.ru}" aparece en ${palabras.get(clave)} y en ${archivo}`);
    else palabras.set(clave, archivo);
  });
}

// Texto en ruso: sin letras latinas y con el acento sobre una vocal.
function revisarRuso(texto, donde) {
  if (LATINA.test(texto)) errores.push(`${donde}: "${texto}" tiene letras latinas mezcladas`);
  [...texto].forEach((ch, j, arr) => {
    if (ch === "́" && !VOCAL.test(arr[j - 1] || "")) errores.push(`${donde}: el acento de "${texto}" no está sobre una vocal`);
  });
}
const limpiar = (s) => String(s).replace(/́/g, "").toLowerCase().replace(/ё/g, "е").replace(/[.,!?¿¡«»—–-]/g, " ").split(/\s+/).filter(Boolean);

for (const archivo of manifest.mazos || []) {
  const ruta = `data/${archivo}`;
  if (!existsSync(ruta)) continue;
  let mazo;
  try { mazo = JSON.parse(readFileSync(ruta, "utf8")); } catch { continue; }
  (mazo.tarjetas || []).forEach((t, i) => {
    if (t.ejemplo) {
      const donde = `${archivo} tarjeta ${i + 1} (ejemplo)`;
      if (!t.ejemplo.ru || !t.ejemplo.es) errores.push(`${donde}: el ejemplo necesita "ru" y "es"`);
      else revisarRuso(t.ejemplo.ru, donde);
    }
  });
  (mazo.frases || []).forEach((f, i) => {
    const donde = `${archivo} frase ${i + 1} (${f.id || "sin id"})`;
    if (!f.id) errores.push(`${donde}: falta "id"`);
    if (!f.idea || !Array.isArray(f.fichas) || !Array.isArray(f.validas) || !f.validas.length) {
      errores.push(`${donde}: necesita "idea", "fichas" y "validas"`);
      return;
    }
    [...f.fichas, ...(f.distractores || []), f.texto || ""].forEach((x) => revisarRuso(x, donde));
    const base = limpiar(f.fichas.join(" ")).sort().join("|");
    for (const v of f.validas) {
      revisarRuso(v, donde);
      // Una válida puede cambiar fichas por sinónimos que estén en "distractores" (p. ej. здесь → тут).
      const permitidas = new Set([...f.fichas, ...(f.distractores || [])].flatMap((x) => limpiar(x)));
      const mias = limpiar(v);
      if (limpiar(v).sort().join("|") !== base && !(mias.length === limpiar(f.fichas.join(" ")).length && mias.every((x) => permitidas.has(x)))) errores.push(`${donde}: «${v}» no usa exactamente las fichas`);
    }
    if (f.texto && !f.validas.some((v) => limpiar(v).join(" ") === limpiar(f.texto).join(" "))) {
      errores.push(`${donde}: "texto" no coincide con ninguna respuesta válida`);
    }
    if (!Array.isArray(f.opciones) || !f.opciones.includes(f.es)) errores.push(`${donde}: "opciones" debe incluir la traducción "es"`);
    revisarFrase3(f, donde, base);
  });
}

// Campos 3.0 de las frases: bloques, fijo, errores y diccionario.
function revisarFrase3(f, donde, base) {
  const fichas = new Set(f.fichas.map((x) => limpiar(x).join(" ")));
  const extra = new Set((f.distractores || []).map((x) => limpiar(x).join(" ")));
  if (f.bloques !== undefined) {
    if (!Array.isArray(f.bloques) || !f.bloques.every((b) => Array.isArray(b) && b.length)) {
      errores.push(`${donde}: "bloques" debe ser una lista de listas de fichas`);
    } else if (limpiar(f.bloques.flat().join(" ")).sort().join("|") !== base) {
      errores.push(`${donde}: "bloques" debe usar exactamente las fichas, cada una una vez`);
    }
  }
  if (f.fijo !== undefined && typeof f.fijo !== "boolean") errores.push(`${donde}: "fijo" debe ser true o false`);
  if (f.fijo === false && !Array.isArray(f.bloques)) avisos.push(`${donde}: "fijo": false sin "bloques" no cambia nada`);
  if (f.errores !== undefined) {
    if (!Array.isArray(f.errores)) errores.push(`${donde}: "errores" debe ser una lista`);
    else f.errores.forEach((e, j) => {
      const d = `${donde} error ${j + 1}`;
      if (!e || !e.explica) errores.push(`${d}: falta "explica"`);
      if (e.tipo === "distractor") {
        if (!e.ficha) errores.push(`${d}: un error "distractor" necesita "ficha"`);
        else if (!extra.has(limpiar(e.ficha).join(" "))) errores.push(`${d}: «${e.ficha}» no está en "distractores"`);
      } else if (e.tipo === "bloque") {
        const run = (e.fichas || []).map((x) => limpiar(x).join(" "));
        const ok = Array.isArray(f.bloques) && f.bloques.some((b) => limpiar(b.join(" ")).join(" ") === limpiar(run.join(" ")).join(" "));
        if (!run.length) errores.push(`${d}: un error "bloque" necesita "fichas"`);
        else if (!ok) errores.push(`${d}: las fichas «${run.join(" ")}» no forman uno de los "bloques"`);
      } else if (e.tipo !== "orden") errores.push(`${d}: "tipo" debe ser distractor, bloque u orden`);
    });
  }
  if (f.diccionario !== undefined) {
    if (!Array.isArray(f.diccionario)) { errores.push(`${donde}: "diccionario" debe ser una lista`); return; }
    const vistas = new Set();
    f.diccionario.forEach((e, j) => {
      const d = `${donde} diccionario ${j + 1}`;
      if (!e.ficha || !e.forma || !e.es) { errores.push(`${d}: necesita "ficha", "forma" y "es"`); return; }
      const k = limpiar(e.ficha).join(" ");
      if (!fichas.has(k) && !extra.has(k)) errores.push(`${d}: «${e.ficha}» no es ficha ni distractor de la frase`);
      vistas.add(k);
      revisarRuso(e.forma, d);
      if (e.porque !== undefined && typeof e.porque !== "string") errores.push(`${d}: "porque" debe ser texto`);
    });
    for (const k of fichas) if (!vistas.has(k)) avisos.push(`${donde}: la ficha «${k}» no tiene entrada en "diccionario"`);
  }
}

// ---------- 3.0: ruta, ejercicios, lectura y dudas ----------
const leer = (ruta) => {
  if (!existsSync(ruta)) { errores.push(`${ruta}: no existe`); return null; }
  try { return JSON.parse(readFileSync(ruta, "utf8")); } catch (e) { errores.push(`${ruta}: JSON inválido (${e.message})`); return null; }
};

const ruta3 = leer("data/ruta.json");
// 4.2.0: paradas de gramática (data/gramatica/paradas.json), opcional mientras se escribe.
const paradasJson = existsSync("data/gramatica/paradas.json") ? leer("data/gramatica/paradas.json") : null;
const paradaIds = new Set();
if (paradasJson) {
  const lista = Array.isArray(paradasJson) ? paradasJson : paradasJson.paradas;
  if (!Array.isArray(lista)) errores.push('paradas.json: debe ser una lista de paradas (o {"paradas": [...]})');
  const eligeIds = new Set();
  (lista || []).forEach((p, i) => {
    const d = `paradas.json ${p.id || `parada ${i + 1}`}`;
    if (!p.id || paradaIds.has(p.id)) errores.push(`${d}: falta "id" o está repetido`);
    paradaIds.add(p.id);
    if (!p.titulo) errores.push(`${d}: falta "titulo"`);
    if (p.ru) revisarRuso(p.ru, d);
    if (!Array.isArray(p.puntos) || !p.puntos.length) errores.push(`${d}: falta la lista "puntos"`);
    else if (p.puntos.length > 3) avisos.push(`${d}: tiene ${p.puntos.length} puntos (máximo 3)`);
    (p.ejemplos || []).forEach((x, j) => {
      if (!x.ru || !x.es) errores.push(`${d} ejemplo ${j + 1}: necesita "ru" y "es"`);
      else revisarRuso(x.ru, `${d} ejemplo ${j + 1}`);
    });
    if (p.tags !== undefined && !Array.isArray(p.tags)) errores.push(`${d}: "tags" debe ser una lista`);
    if (!Array.isArray(p.elige) || !p.elige.length) errores.push(`${d}: falta la lista "elige"`);
    else {
      if (p.elige.length < 6 || p.elige.length > 8) avisos.push(`${d}: tiene ${p.elige.length} ejercicios «Elige la forma» (se piden 6 a 8)`);
      p.elige.forEach((e, j) => {
        const de = `${d} elige ${j + 1}`;
        if (!e.id || eligeIds.has(e.id)) errores.push(`${de}: falta "id" o está repetido`);
        eligeIds.add(e.id);
        if (!e.frase || !e.frase.includes("___")) errores.push(`${de}: "frase" necesita el hueco ___`);
        if (!Array.isArray(e.opciones) || e.opciones.length < 2 || e.opciones.length > 3) errores.push(`${de}: "opciones" debe tener 2 o 3 formas`);
        else if (!e.opciones.includes(e.correcta)) errores.push(`${de}: "correcta" no está en "opciones"`);
        else if (new Set(e.opciones).size !== e.opciones.length) errores.push(`${de}: hay opciones repetidas`);
        if (!e.texto || !e.es || !e.porque) errores.push(`${de}: necesita "texto", "es" y "porque"`);
        for (const k of ["frase", "texto", "base"]) if (e[k]) revisarRuso(e[k], de);
        (e.opciones || []).forEach((o) => revisarRuso(o, de));
      });
    }
  });
}
if (ruta3) {
  const mods = new Set();
  const usados = new Map();
  const temasRuta = new Set();
  const antes = [];
  const sinParada = [];
  (ruta3.modulos || []).forEach((m) => {
    if (!m.id || mods.has(m.id)) errores.push(`ruta.json: módulo sin id o repetido (${m.id})`);
    mods.add(m.id);
    if (!m.titulo) errores.push(`ruta.json ${m.id}: falta "titulo"`);
    if (!Array.isArray(m.temas) || !m.temas.length) { errores.push(`ruta.json ${m.id}: falta la lista "temas"`); return; }
    m.temas.forEach((t) => {
      const clave = t.bloque ? `${t.id}:${t.bloque}` : t.id;
      const d = `ruta.json ${m.id}/${clave}`;
      if (!t.es) errores.push(`${d}: falta "es"`);
      if (t.leer) return;
      if (t.tipo === "dialogo") return; // diálogo final (todavía no existe)
      if (t.tipo === "parada") {
        if (!t.titulo) errores.push(`${d}: la parada necesita "titulo"`);
        if (usados.has(`parada:${t.id}`)) errores.push(`${d}: la parada ya está en ${usados.get(`parada:${t.id}`)}`);
        usados.set(`parada:${t.id}`, m.id);
        if (t.antes) antes.push([d, t.antes]);
        if (paradasJson && !t.nuevo && !paradaIds.has(t.id)) sinParada.push(t.id);
        return;
      }
      if (t.tipo) { errores.push(`${d}: "tipo" desconocido (${t.tipo})`); return; }
      if (!ids.has(t.id)) {
        if (t.nuevo) avisos.push(`${d}: el mazo nuevo todavía no existe`);
        else errores.push(`${d}: el tema no existe en data/mazos.json`);
        return;
      }
      if (usados.has(clave)) errores.push(`${d}: ya está en ${usados.get(clave)}`);
      usados.set(clave, m.id);
      usados.set(t.id, usados.get(t.id) || m.id);
      temasRuta.add(clave);
      if (t.bloque && !(bloques.get(t.id) || new Set()).has(t.bloque)) avisos.push(`${d}: ninguna tarjeta núcleo del mazo tiene "bloque": "${t.bloque}"`);
    });
  });
  if (sinParada.length) avisos.push(`ruta.json: ${sinParada.length} paradas todavía sin contenido en paradas.json (se ven como «pronto»): ${sinParada.join(", ")}`);
  for (const [d, a] of antes) if (!temasRuta.has(a)) avisos.push(`${d}: "antes" apunta a «${a}», que no está en la ruta`);
  // Calendario (meses, días y estaciones) y fiestas abren el Módulo 3, en ese orden.
  const m3 = (ruta3.modulos || []).find((m) => m.id === "m3");
  const cal = m3 && m3.temas.findIndex((t) => t.id === "calendario");
  const fie = m3 && m3.temas.findIndex((t) => t.id === "fiestas");
  if (!m3 || cal !== 0 || fie !== 1) errores.push('ruta.json: "calendario" y "fiestas" deben ser los dos primeros temas del Módulo 3');
  const resumen = (ruta3.modulos || []).map((m) => `${m.id}: ${m.temas.filter((t) => !t.leer && !t.tipo).length} temas, ${m.temas.filter((t) => t.tipo === "parada").length} paradas`).join(" · ");
  console.log(`Ruta: ${resumen}`);
  const biblio = new Set(ruta3.biblioteca || []);
  for (const id of ids) if (!usados.has(id) && !biblio.has(id)) avisos.push(`ruta.json: el mazo "${id}" no está en la ruta (solo en Biblioteca)`);
}

// Archivos de ejercicios que existen pero no están en data/mazos.json: la app no los carga.
if (existsSync("data/ejercicios")) {
  for (const f of readdirSync("data/ejercicios")) {
    const id = f.replace(/\.json$/, "");
    if (f.endsWith(".json") && !(manifest.ejercicios || []).includes(id)) errores.push(`data/ejercicios/${f}: no está en la lista "ejercicios" de data/mazos.json (la app no lo carga)`);
  }
}

// Diálogos y cajas pueden ir dentro del mazo ("dialogos" / "cajas") o en data/ejercicios/<id>.json.
const ejercicios = (manifest.ejercicios || []).map((a) => [a, `data/ejercicios/${a}.json`, leer(`data/ejercicios/${a}.json`)]);
for (const archivo of manifest.mazos || []) {
  const ruta = `data/${archivo}`;
  if (!existsSync(ruta)) continue;
  let mazo;
  try { mazo = JSON.parse(readFileSync(ruta, "utf8")); } catch { continue; }
  if (mazo.dialogos || mazo.cajas) ejercicios.push([mazo.id, ruta, mazo]);
}
for (const [archivo, ruta, e] of ejercicios) {
  if (!e) continue;
  if (!ids.has(archivo)) errores.push(`${ruta}: no hay un mazo "${archivo}"`);
  const idsEj = new Set();
  (e.dialogos || []).forEach((dl, i) => {
    const d = `${ruta} diálogo ${i + 1}`;
    if (!dl.id || idsEj.has(dl.id)) errores.push(`${d}: falta "id" o está repetido`);
    idsEj.add(dl.id);
    if (!dl.titulo || !Array.isArray(dl.mensajes) || !dl.mensajes.length) { errores.push(`${d}: necesita "titulo" y "mensajes"`); return; }
    let hayOpciones = false;
    dl.mensajes.forEach((m, j) => {
      const dm = `${d} mensaje ${j + 1}`;
      if (!m.de || !m.ru || !m.es) errores.push(`${dm}: necesita "de", "ru" y "es"`);
      else revisarRuso(m.ru, dm);
      if (m.opciones !== undefined) {
        hayOpciones = true;
        if (!Array.isArray(m.opciones) || m.opciones.length < 2) { errores.push(`${dm}: "opciones" necesita al menos 2`); return; }
        const ok = m.opciones.filter((o) => o.correcta === true).length;
        if (ok !== 1) errores.push(`${dm}: debe haber exactamente una opción "correcta" (hay ${ok})`);
        m.opciones.forEach((o) => {
          if (!o.ru || !o.porque) errores.push(`${dm}: cada opción necesita "ru" y "porque"`);
          else revisarRuso(o.ru, dm);
        });
      }
    });
    if (!hayOpciones) avisos.push(`${d}: no tiene ningún mensaje con "opciones"`);
  });
  (e.cajas || []).forEach((c, i) => {
    const d = `${ruta} cajas ${i + 1}`;
    if (!c.id || idsEj.has(c.id)) errores.push(`${d}: falta "id" o está repetido`);
    idsEj.add(c.id);
    if (!c.pregunta || !Array.isArray(c.cajas) || c.cajas.length < 2 || !Array.isArray(c.items) || !c.items.length) {
      errores.push(`${d}: necesita "pregunta", 2 o más "cajas" e "items"`);
      return;
    }
    const usadas = new Set();
    c.items.forEach((it, j) => {
      const di = `${d} item ${j + 1}`;
      if (!it.ru || !it.porque) errores.push(`${di}: necesita "ru" y "porque"`);
      else revisarRuso(it.ru, di);
      if (!c.cajas.includes(it.caja)) errores.push(`${di}: la caja «${it.caja}» no está en "cajas"`);
      usadas.add(it.caja);
    });
    for (const k of c.cajas) if (!usadas.has(k)) avisos.push(`${d}: la caja «${k}» queda vacía`);
  });
}

const lect = leer("data/lectura/lectura.json");
if (lect) {
  if (!Array.isArray(lect.pasos) || lect.pasos.length !== 6) errores.push(`lectura.json: debe tener 6 pasos (tiene ${(lect.pasos || []).length})`);
  (lect.pasos || []).forEach((p, i) => {
    const d = `lectura.json paso ${i + 1}`;
    if (!p.id || !p.titulo || !p.intro) errores.push(`${d}: necesita "id", "titulo" e "intro"`);
    if (!Array.isArray(p.letras) || !p.letras.length) errores.push(`${d}: falta la lista "letras"`);
    else p.letras.forEach((l, j) => {
      if (!l.letra || !l.sonido) errores.push(`${d} letra ${j + 1}: necesita "letra" y "sonido"`);
      (l.ejemplos || []).forEach((x) => { if (x.ru) revisarRuso(x.ru, `${d} letra ${j + 1}`); });
    });
    if (!Array.isArray(p.practica) || !p.practica.length) errores.push(`${d}: falta la "practica"`);
    else p.practica.forEach((x, j) => {
      if (!x.ru || !x.es) errores.push(`${d} práctica ${j + 1}: necesita "ru" y "es"`);
      else revisarRuso(x.ru, `${d} práctica ${j + 1}`);
    });
  });
}

// Comprensión lectora (data/comprension/comprension.json, opcional): historias por tema con
// escenas, líneas, diccionario de cada palabra que se puede tocar y 3 preguntas de 4 opciones.
const comp = existsSync("data/comprension/comprension.json") ? leer("data/comprension/comprension.json") : null;
if (comp) {
  const RU_PAL = /[а-яё\u0301]+/gi;
  const nrm = (s) => String(s).replace(/\u0301/g, "").toLowerCase().replace(/ё/g, "е").trim();
  const frasesDe = (t) => String(t || "").trim().split(/(?<=[.!?])\s+/).filter(Boolean).length;
  const idsComp = new Set();
  if (!Array.isArray(comp.lecturas)) errores.push('comprension.json: falta la lista "lecturas"');
  (comp.lecturas || []).forEach((l, i) => {
    const d = `comprension.json ${l.id || `lectura ${i + 1}`}`;
    if (!l.id || idsComp.has(l.id)) errores.push(`${d}: falta "id" o está repetido`);
    idsComp.add(l.id);
    if (!ids.has(l.tema)) errores.push(`${d}: el tema «${l.tema}» no es un mazo`);
    if (!l.titulo || !l.titulo_es || !l.tema_es) errores.push(`${d}: necesita "titulo", "titulo_es" y "tema_es"`);
    else revisarRuso(l.titulo, d);
    const pers = l.personajes && typeof l.personajes === "object" ? l.personajes : {};
    for (const [k, p] of Object.entries(pers)) {
      if (k === "narr") errores.push(`${d}: "narr" es la narración, no un personaje`);
      if (!p || !p.nombre || !["izq", "der"].includes(p.lado)) errores.push(`${d} personaje ${k}: necesita "nombre" y "lado" (izq o der)`);
      else revisarRuso(p.nombre, `${d} personaje ${k}`);
    }
    const dic = new Map();
    (l.diccionario || []).forEach((x, j) => {
      const dd = `${d} diccionario ${j + 1}`;
      if (!x.ficha || !x.forma || !x.es) { errores.push(`${dd}: necesita "ficha", "forma" y "es"`); return; }
      revisarRuso(x.ficha, dd);
      revisarRuso(x.forma, dd);
      if (!x.fonetica) avisos.push(`${dd}: «${x.ficha}» no tiene "fonetica"`);
      if (nrm(x.ficha) !== nrm(x.forma) && !x.porque) avisos.push(`${dd}: «${x.ficha}» cambia (→ ${x.forma}) pero no tiene "porque"`);
      if (dic.has(nrm(x.ficha))) errores.push(`${dd}: «${x.ficha}» está repetida`);
      dic.set(nrm(x.ficha), x);
    });
    const usadas = new Set();
    let nLineas = 0;
    if (!Array.isArray(l.escenas) || !l.escenas.length) errores.push(`${d}: falta la lista "escenas"`);
    (l.escenas || []).forEach((sc, si) => {
      const ds = `${d} escena ${si + 1}`;
      if (!["dia", "noche"].includes(sc.momento)) errores.push(`${ds}: "momento" debe ser "dia" o "noche"`);
      if (!Array.isArray(sc.lineas) || !sc.lineas.length) { errores.push(`${ds}: falta la lista "lineas"`); return; }
      sc.lineas.forEach((ln, li) => {
        const dl = `${ds} línea ${li + 1}`;
        nLineas++;
        if (!ln.ru || !ln.es || !ln.fonetica) { errores.push(`${dl}: necesita "ru", "fonetica" y "es"`); return; }
        revisarRuso(ln.ru, dl);
        if (ln.quien !== "narr" && !pers[ln.quien]) errores.push(`${dl}: «${ln.quien}» no es "narr" ni un personaje`);
        if (ln.quien === "narr" && li > 0) avisos.push(`${dl}: la narración va primero en su escena`);
        for (const w of ln.ru.match(RU_PAL) || []) {
          if (!dic.has(nrm(w))) errores.push(`${dl}: la palabra «${w}» no está en "diccionario"`);
          else usadas.add(nrm(w));
        }
        const n = frasesDe(ln.ru);
        if (n > 1 && (frasesDe(ln.fonetica) !== n || frasesDe(ln.es) !== n)) avisos.push(`${dl}: la fonética o el español no tienen las mismas ${n} frases que el ruso (el Diccionario mostrará la línea completa)`);
      });
    });
    for (const [k, x] of dic) if (!usadas.has(k)) avisos.push(`${d}: «${x.ficha}» está en "diccionario" pero no en el texto`);
    if (!Array.isArray(l.preguntas) || !l.preguntas.length) errores.push(`${d}: falta la lista "preguntas"`);
    (l.preguntas || []).forEach((p, j) => {
      const dp = `${d} pregunta ${j + 1}`;
      if (!p.q || !p.explicacion) errores.push(`${dp}: necesita "q" y "explicacion"`);
      if (!Array.isArray(p.opciones) || p.opciones.length !== 4 || new Set(p.opciones).size !== 4) errores.push(`${dp}: necesita 4 "opciones" distintas`);
      else if (!p.opciones.includes(p.ok)) errores.push(`${dp}: "ok" debe ser una de las "opciones"`);
    });
    if (nLineas === 0) errores.push(`${d}: no tiene líneas`);
  });
}

const dudas = leer("data/gramatica/dudas.json");
if (dudas) {
  for (const [id, d] of Object.entries(dudas)) {
    if (!ids.has(id)) errores.push(`dudas.json: el mazo "${id}" no existe`);
    if (!d.titulo || !Array.isArray(d.puntos) || !d.puntos.length) errores.push(`dudas.json ${id}: necesita "titulo" y "puntos"`);
    (d.ejemplos || []).forEach((x, j) => {
      if (!x.ru || !x.es) errores.push(`dudas.json ${id} ejemplo ${j + 1}: necesita "ru" y "es"`);
      else revisarRuso(x.ru, `dudas.json ${id} ejemplo ${j + 1}`);
    });
  }
}

// 4.2.0: "desde" (paso de la Ruta a partir del cual sale el ejercicio) y "extra" en frases, diálogos y cajas.
if (ruta3) {
  const pasos = new Set();
  for (const m of ruta3.modulos || []) for (const t of m.temas || []) pasos.add(t.tipo === "parada" ? t.id : t.bloque ? `${t.id}:${t.bloque}` : t.id);
  const revisarDesde = (x, d) => {
    if (x.desde !== undefined && (typeof x.desde !== "string" || !pasos.has(x.desde))) errores.push(`${d}: "desde" («${x.desde}») no es un paso de data/ruta.json`);
    if (x.extra !== undefined && typeof x.extra !== "boolean") errores.push(`${d}: "extra" debe ser true o false`);
  };
  for (const archivo of manifest.mazos || []) {
    if (!existsSync(`data/${archivo}`)) continue;
    let mz; try { mz = JSON.parse(readFileSync(`data/${archivo}`, "utf8")); } catch { continue; }
    (mz.frases || []).forEach((f, i) => revisarDesde(f, `${archivo} frase ${f.id || i + 1}`));
    for (const k of ["dialogos", "cajas"]) (mz[k] || []).forEach((x, i) => revisarDesde(x, `${archivo} ${k} ${x.id || i + 1}`));
  }
  for (const [archivo, ruta, e] of ejercicios) {
    if (!e) continue;
    for (const k of ["dialogos", "cajas"]) (e[k] || []).forEach((x, i) => revisarDesde(x, `${ruta} ${k} ${x.id || i + 1}`));
  }
}

for (const a of avisos) console.log("Aviso:", a);
for (const e of errores) console.log("Error:", e);
console.log(`\n${manifest.mazos.length} mazos · ${total} tarjetas · ${errores.length} errores · ${avisos.length} avisos`);
process.exit(errores.length ? 1 : 0);
