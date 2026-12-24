// Canal RSS del podcast, según los requisitos de Apple Podcasts.
const x = s => String(s ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
const clock = s => [Math.floor(s / 3600), Math.floor(s / 60) % 60, Math.floor(s) % 60].map(n => String(n).padStart(2, "0")).join(":");

/* base: "https://….workers.dev"; episodes: [{id, title, at (ms), seconds, bytes, chapters: [{title, start, sources: [{title, url}]}]}], el más nuevo primero */
export function feedXml({ title, description, base, token, episodes }){
  const items = episodes.map(e => {
    const notes = e.chapters.map(c => `<p><b>${clock(c.start)} ${x(c.title)}</b></p>` + (c.sources?.length ? `<ul>${c.sources.map(s => `<li><a href="${x(s.url)}">${x(s.title)}</a></li>`).join("")}</ul>` : "")).join("") + "<p>Programa hecho con IA. Puede tener errores.</p>";
    return `<item>
<title>${x(e.title)}</title>
<guid isPermaLink="false">${x(e.id)}</guid>
<pubDate>${new Date(e.at).toUTCString()}</pubDate>
<description>${x(notes)}</description>
<enclosure url="${x(`${base}/podcast/${token}/${encodeURIComponent(e.id)}.mp3`)}" length="${e.bytes}" type="audio/mpeg"/>
<itunes:duration>${Math.round(e.seconds)}</itunes:duration>
<itunes:explicit>false</itunes:explicit>
</item>`;
  }).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd" xmlns:content="http://purl.org/rss/1.0/modules/content/">
<channel>
<title>${x(title)}</title>
<link>${x(base)}</link>
<language>es-ES</language>
<description>${x(description)}</description>
<itunes:author>${x(title)}</itunes:author>
<itunes:image href="${x(base + "/img/portada.png")}"/>
<itunes:category text="News"/>
<itunes:explicit>false</itunes:explicit>
<itunes:block>Yes</itunes:block>
${items}
</channel>
</rss>`;
}
