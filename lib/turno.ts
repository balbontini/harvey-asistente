// Turno 10x10 de Tomás: 10 días de turno y 10 de descanso (ciclo de 20 días).
// - Día 10 de turno: trabaja y ese mismo día BAJA a su casa.
// - Día 10 de descanso: ese día SUBE a faena; al día siguiente es el día 1 de turno.
// `inicio` = el DÍA 1 DE TURNO de cualquier ciclo (no el día de viaje), AAAA-MM-DD.
// Ejemplo real: sube el 5-nov (día 10 de descanso), día 1 de turno el 6-nov,
// baja el 15-nov (día 10 de turno), día 1 de descanso el 16-nov, sube el 25-nov.

export type EstadoTurno = {
  enFaena: boolean;
  dia: number; // día dentro del bloque (1–10)
  diasParaViaje: number; // 0 = hoy viaja
  fechaViaje: string; // AAAA-MM-DD del próximo viaje (bajada si está en faena, subida si está en casa)
  primerDiaSiguiente: string; // AAAA-MM-DD del día 1 del bloque siguiente
  texto: string; // frase lista para decir
};

const DIA = 86400000;

export function hoyChile(fecha = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago" }).format(fecha);
}

function aDia(iso: string): number {
  const [a, m, d] = iso.split("-").map(Number);
  return Date.UTC(a, m - 1, d) / DIA;
}

function desdeDia(n: number): string {
  return new Date(n * DIA).toISOString().slice(0, 10);
}

export function fechaLarga(iso: string): string {
  const [a, m, d] = iso.split("-").map(Number);
  return new Intl.DateTimeFormat("es-CL", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(
    new Date(Date.UTC(a, m - 1, d)),
  );
}

function cuando(dias: number, iso: string): string {
  if (dias === 0) return "hoy";
  if (dias === 1) return `mañana, ${fechaLarga(iso)}`;
  return `en ${dias} días, el ${fechaLarga(iso)}`;
}

export function calcularTurno(inicio: string, hoy = hoyChile()): EstadoTurno | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(inicio) || Number.isNaN(aDia(inicio))) return null;
  const hoyN = aDia(hoy);
  const pos = (((hoyN - aDia(inicio)) % 20) + 20) % 20; // 0–9 turno, 10–19 descanso
  const enFaena = pos < 10;
  const dia = enFaena ? pos + 1 : pos - 9;
  const diasParaViaje = 10 - dia; // el viaje es siempre el día 10 del bloque
  const fechaViaje = desdeDia(hoyN + diasParaViaje);
  const primerDiaSiguiente = desdeDia(hoyN + diasParaViaje + 1);

  const texto = enFaena
    ? dia === 10
      ? `Está en su día 10 de turno: hoy termina y baja a su casa. Mañana, ${fechaLarga(primerDiaSiguiente)}, es su primer día de descanso.`
      : `Está en faena, día ${dia} de 10 de turno. Baja ${cuando(diasParaViaje, fechaViaje)}, que es su día 10.`
    : dia === 10
      ? `Está en su día 10 de descanso: hoy sube a faena. Mañana, ${fechaLarga(primerDiaSiguiente)}, es su primer día de turno.`
      : `Está en casa, día ${dia} de 10 de descanso. Sube a faena ${cuando(diasParaViaje, fechaViaje)}, su día 10, y empieza turno el ${fechaLarga(primerDiaSiguiente)}.`;

  return { enFaena, dia, diasParaViaje, fechaViaje, primerDiaSiguiente, texto };
}
