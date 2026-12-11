// Harvey · lector de Gmail (SOLO LECTURA).
// Vive en la cuenta de Google de Tomás. Solo tiene permiso gmail.readonly:
// no puede enviar, borrar ni modificar correos.
// Harvey lo llama con una clave secreta (TOKEN, en secreto.js, que no va a GitHub).
// Usa el servicio avanzado "Gmail" de Apps Script.

function doPost(e) {
  let datos = {};
  try {
    datos = JSON.parse(e.postData.contents || "{}");
  } catch (err) {
    return responder({ error: "JSON inválido" });
  }
  if (!datos.token || datos.token !== TOKEN) return responder({ error: "No autorizado" });

  try {
    if (datos.accion === "buscar") return responder({ correos: buscar(datos.q || "in:inbox newer_than:1d", datos.max || 15) });
    if (datos.accion === "leer") return responder({ correo: leer(datos.id) });
    if (datos.accion === "ping") return responder({ ok: true, perfil: Gmail.Users.getProfile("me").emailAddress });
    if (datos.accion === "eventos") return responder({ eventos: eventos(datos.desde, datos.hasta) });
    if (datos.accion === "crear_evento") return responder({ evento: crearEvento(datos) });
    if (datos.accion === "tareas") return responder({ tareas: tareas() });
    if (datos.accion === "crear_tarea") return responder({ tarea: crearTarea(datos.titulo, datos.fecha, datos.notas) });
    if (datos.accion === "completar_tarea") return responder({ ok: completarTarea(datos.lista, datos.id) });
    if (datos.accion === "contactos") return responder({ contactos: contactos(datos.q) });
    if (datos.accion === "buscar_archivos") return responder({ archivos: buscarArchivos(datos.q) });
    if (datos.accion === "leer_archivo") return responder({ archivo: leerArchivo(datos.id) });
    if (datos.accion === "crear_borrador") return responder({ borrador: crearBorrador(datos) });
    if (datos.accion === "enviar_borrador") return responder({ enviado: enviarBorrador(datos.id) });
    return responder({ error: "Acción desconocida" });
  } catch (err) {
    return responder({ error: String(err && err.message ? err.message : err) });
  }
}

function doGet() {
  return responder({ ok: true, info: "Harvey · lector de Gmail" });
}

function responder(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function cabecera(msg, nombre) {
  const h = (msg.payload && msg.payload.headers) || [];
  for (let i = 0; i < h.length; i++) if (h[i].name.toLowerCase() === nombre.toLowerCase()) return h[i].value;
  return "";
}

function buscar(q, max) {
  max = Math.min(Math.max(1, Number(max) || 15), 100);
  const lista = Gmail.Users.Messages.list("me", { q: q, maxResults: max });
  const mensajes = lista.messages || [];
  return mensajes.map(function (ref) {
    const m = Gmail.Users.Messages.get("me", ref.id, {
      format: "metadata",
      metadataHeaders: ["From", "Subject", "Date"],
    });
    return {
      id: m.id,
      de: cabecera(m, "From"),
      asunto: cabecera(m, "Subject"),
      fecha: cabecera(m, "Date"),
      extracto: m.snippet || "",
      noLeido: (m.labelIds || []).indexOf("UNREAD") >= 0,
      etiquetas: m.labelIds || [],
    };
  });
}

// El servicio avanzado de Gmail a veces entrega el cuerpo ya decodificado (arreglo de bytes)
// y otras como texto base64 (con o sin relleno). Se aceptan todos los casos.
function decodificar(data) {
  if (Array.isArray(data)) return Utilities.newBlob(data).getDataAsString("UTF-8");
  const s = String(data);
  const relleno = s + "===".slice((s.length + 3) % 4);
  try {
    return Utilities.newBlob(Utilities.base64DecodeWebSafe(relleno)).getDataAsString("UTF-8");
  } catch (e) {
    try {
      return Utilities.newBlob(Utilities.base64Decode(relleno)).getDataAsString("UTF-8");
    } catch (e2) {
      return "";
    }
  }
}

function textoDe(parte) {
  if (!parte) return "";
  if (parte.mimeType === "text/plain" && parte.body && parte.body.data) return decodificar(parte.body.data);
  const hijos = parte.parts || [];
  for (let i = 0; i < hijos.length; i++) {
    const t = textoDe(hijos[i]);
    if (t) return t;
  }
  if (parte.mimeType === "text/html" && parte.body && parte.body.data) {
    return decodificar(parte.body.data)
      .replace(/<style[\s\S]*?<\/style>/gi, "")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ");
  }
  return "";
}

function leer(id) {
  if (!id) throw new Error("Falta el id");
  const m = Gmail.Users.Messages.get("me", id, { format: "full" });
  return {
    id: m.id,
    de: cabecera(m, "From"),
    asunto: cabecera(m, "Subject"),
    fecha: cabecera(m, "Date"),
    texto: textoDe(m.payload).slice(0, 6000),
  };
}

// Ejecútela una vez desde el editor para dar el permiso de lectura.
function autorizar() {
  const r = buscar("in:inbox", 1);
  Logger.log("Listo. Harvey puede leer su Gmail. Correos de prueba: " + r.length);
}

// ---------------- Calendario (Google Calendar principal) ----------------
function eventos(desde, hasta) {
  const ini = desde ? new Date(desde) : new Date();
  const fin = hasta ? new Date(hasta) : new Date(ini.getTime() + 7 * 86400000);
  return CalendarApp.getDefaultCalendar()
    .getEvents(ini, fin)
    .slice(0, 50)
    .map(function (e) {
      return {
        id: e.getId(),
        titulo: e.getTitle(),
        inicio: e.getStartTime().toISOString(),
        fin: e.getEndTime().toISOString(),
        todoElDia: e.isAllDayEvent(),
        lugar: e.getLocation() || "",
      };
    });
}

function crearEvento(d) {
  if (!d.titulo || !d.inicio) throw new Error("Falta título o inicio");
  const cal = CalendarApp.getDefaultCalendar();
  const opciones = { description: d.descripcion || "Creado por Harvey", location: d.lugar || "" };
  const e = d.todoElDia
    ? cal.createAllDayEvent(d.titulo, new Date(d.inicio), opciones)
    : cal.createEvent(d.titulo, new Date(d.inicio), new Date(d.fin || new Date(new Date(d.inicio).getTime() + 3600000)), opciones);
  return { id: e.getId(), titulo: e.getTitle(), inicio: e.getStartTime().toISOString() };
}

// ---------------- Tareas (Google Tasks, lista principal) ----------------
function listaPrincipal() {
  const listas = Tasks.Tasklists.list({ maxResults: 10 }).items || [];
  if (!listas.length) throw new Error("No hay listas de tareas");
  return listas[0].id;
}

function tareas() {
  const lista = listaPrincipal();
  const items = Tasks.Tasks.list(lista, { showCompleted: false, maxResults: 50 }).items || [];
  return items.map(function (t) {
    return { id: t.id, lista: lista, titulo: t.title, vence: t.due || "", notas: t.notes || "" };
  });
}

function crearTarea(titulo, fecha, notas) {
  if (!titulo) throw new Error("Falta el título");
  const t = { title: String(titulo).slice(0, 200), notes: notas || "" };
  if (fecha) t.due = new Date(fecha).toISOString();
  const r = Tasks.Tasks.insert(t, listaPrincipal());
  return { id: r.id, titulo: r.title };
}

function completarTarea(lista, id) {
  Tasks.Tasks.patch({ status: "completed" }, lista || listaPrincipal(), id);
  return true;
}

// ---------------- Contactos (solo lectura) ----------------
function contactos(q) {
  if (!q) return [];
  const r = People.People.searchContacts({ query: String(q), readMask: "names,phoneNumbers,emailAddresses", pageSize: 10 });
  return (r.results || []).map(function (x) {
    const p = x.person || {};
    return {
      nombre: ((p.names || [])[0] || {}).displayName || "",
      telefonos: (p.phoneNumbers || []).map(function (t) { return t.value; }),
      correos: (p.emailAddresses || []).map(function (c) { return c.value; }),
    };
  });
}

// ---------------- Drive (solo lectura) ----------------
function buscarArchivos(q) {
  const termino = String(q || "").replace(/'/g, "");
  const it = DriveApp.searchFiles("trashed = false and (title contains '" + termino + "' or fullText contains '" + termino + "')");
  const out = [];
  while (it.hasNext() && out.length < 15) {
    const f = it.next();
    out.push({ id: f.getId(), nombre: f.getName(), tipo: f.getMimeType(), modificado: f.getLastUpdated().toISOString() });
  }
  return out;
}

function leerArchivo(id) {
  const f = DriveApp.getFileById(id);
  const tipo = f.getMimeType();
  let texto = "";
  if (tipo === MimeType.GOOGLE_DOCS) texto = DocumentApp.openById(id).getBody().getText();
  else if (tipo === MimeType.GOOGLE_SHEETS) {
    const hojas = SpreadsheetApp.openById(id).getSheets().slice(0, 3);
    texto = hojas
      .map(function (h) {
        const v = h.getDataRange().getDisplayValues().slice(0, 200);
        return "# " + h.getName() + "\n" + v.map(function (fila) { return fila.join(" | "); }).join("\n");
      })
      .join("\n\n");
  } else if (/^text\//.test(tipo)) texto = f.getBlob().getDataAsString();
  else texto = "(Este tipo de archivo no se puede leer como texto: " + tipo + ")";
  return { id: id, nombre: f.getName(), tipo: tipo, texto: texto.slice(0, 15000) };
}

// ---------------- Borradores de Gmail (enviar solo con confirmación desde Harvey) ----------------
function crearBorrador(d) {
  if (!d.para || !d.asunto || !d.cuerpo) throw new Error("Faltan destinatario, asunto o texto");
  const crudo = [
    "To: " + d.para,
    "Subject: =?UTF-8?B?" + Utilities.base64Encode(d.asunto, Utilities.Charset.UTF_8) + "?=",
    "Content-Type: text/plain; charset=UTF-8",
    "",
    d.cuerpo,
  ].join("\r\n");
  const recurso = { message: { raw: Utilities.base64EncodeWebSafe(crudo, Utilities.Charset.UTF_8) } };
  if (d.hilo) recurso.message.threadId = d.hilo;
  const b = Gmail.Users.Drafts.create(recurso, "me");
  return { id: b.id, para: d.para, asunto: d.asunto };
}

function enviarBorrador(id) {
  const r = Gmail.Users.Drafts.send({ id: id }, "me");
  return { id: r.id };
}
