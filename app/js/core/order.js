// El orden aleatorio de una lista. En la lista, items está siempre en el orden en el que suena, que es el que se ve; order son las claves en el orden original, para poder volver.
const channel = item => (item.options[item.sel] || item.options[0]).channel;

// Mezcla lo que suena, sin dos seguidas del mismo canal mientras se pueda. first: la clave que va delante. Lo apartado se queda al final.
export function shuffled(items, first = null, random = Math.random){
  const left = items.filter(i => i.on || i.key === first), out = [], take = i => out.push(...left.splice(left.indexOf(i), 1));
  const head = left.find(i => i.key === first); if (head) take(head);
  while (left.length){
    const other = left.filter(i => !out.length || channel(i) !== channel(out.at(-1))), from = other.length ? other : left;
    take(from[Math.floor(random() * from.length)]);
  }
  return [...out, ...items.filter(i => !out.includes(i))];
}
// Vuelve al orden original. Lo que se haya añadido después va al final.
export function restored(items, order = []){
  const place = i => { const n = order.indexOf(i.key); return n < 0 ? order.length : n };
  return [...items].sort((a, b) => place(a) - place(b));
}
