// Cuándo sale el próximo informativo. Función pura: la hora se pasa como argumento, así se puede probar.
// Se cuenta en horas de Madrid, igual que el servidor (worker/clock.js).
const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Madrid", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });

function madridNow(ms){
  const p = Object.fromEntries(clock.formatToParts(new Date(ms)).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) };
}
// 1 es lunes y 7 domingo, como en los días del documento schedule.
const weekdayOf = date => { const d = new Date(date + "T00:00:00Z").getUTCDay(); return d === 0 ? 7 : d };
const addDays = (date, n) => new Date(Date.parse(date + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);

/* plan = {on, days: [1..7], at: "07:30"}. Devuelve {date, weekday, ahead, at} o null si está apagado o no hay días.
   ahead es cuántos días faltan: 0 hoy, 1 mañana. Si hoy la hora ya ha pasado, no cuenta. */
export function nextRun(plan, ms = Date.now()){
  if (!plan?.on || !plan.days?.length || !/^\d\d:\d\d$/.test(plan.at || "")) return null;
  const [h, m] = plan.at.split(":").map(Number), at = h * 60 + m, now = madridNow(ms);
  for (let ahead = 0; ahead < 8; ahead++){
    const date = addDays(now.date, ahead), weekday = weekdayOf(date);
    if (!plan.days.includes(weekday)) continue;
    if (ahead === 0 && at <= now.minutes) continue;
    return { date, weekday, ahead, at: plan.at };
  }
  return null;
}
