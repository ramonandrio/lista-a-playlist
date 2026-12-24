// Horas de Madrid. El servidor funciona en UTC; así el cambio de hora no afecta.
const format = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Madrid", hourCycle: "h23", weekday: "short", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
const DAYS = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };
export function madrid(ms = Date.now()){
  const p = Object.fromEntries(format.formatToParts(new Date(ms)).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, weekday: DAYS[p.weekday], minutes: Number(p.hour) * 60 + Number(p.minute) };
}
/* ¿Toca preparar ya el informativo? plan = {on, days: [1..7], at: "07:30", last: "2026-12-24"}.
   Empieza 45 minutos antes de la hora y lo sigue intentando hasta 2 horas después. at no puede ser antes de las 05:00. */
export function isDue(plan, ms = Date.now(), lead = 45, late = 120){
  if (!plan?.on || !/^\d\d:\d\d$/.test(plan.at || "")) return false;
  const now = madrid(ms), [h, m] = plan.at.split(":").map(Number), at = h * 60 + m;
  return plan.days.includes(now.weekday) && plan.last !== now.date && now.minutes >= at - lead && now.minutes < at + late;
}
// Día del Pacífico: es cuando YouTube renueva las 100 búsquedas.
export const quotaDay = (ms = Date.now()) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));
