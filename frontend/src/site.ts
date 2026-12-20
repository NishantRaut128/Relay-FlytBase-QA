// Local, deterministic training basemap. One SVG unit is one metre.
export function site() {
  let seed = 23;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let shapes = "";
  const add = (s: string) => (shapes += s);
  for (let x = -1080; x < 1080; x += 270)
    for (let y = -840; y < 840; y += 210) {
      add(
        `<rect x="${x + 10}" y="${y + 10}" width="250" height="190" rx="12" fill="#e4e5d9" stroke="#c1c4b9" stroke-width="2"/>`,
      );
      for (let i = 0; i < 22; i++) {
        const a = x + 14 + random() * 240,
          b = y + 14 + random() * 174;
        add(`<circle cx="${a}" cy="${b}" r="${random() * 9}" fill="#98b99c" opacity=".7"/>`);
      }
      for (let i = 0; i < 3; i++)
        for (let j = 0; j < 2; j++) {
          const a = x + 30 + i * 77,
            b = y + 26 + j * 88;
          if ((x === 270 && y === 0) || (x === -270 && y === -210) || random() < 0.12) {
            add(
              `<circle cx="${a + 30}" cy="${b + 30}" r="32" fill="#b7baae" stroke="#93998c"/><circle cx="${a + 27}" cy="${b + 27}" r="25" fill="#f2f0e9" stroke="#a1a59c"/><circle cx="${a + 27}" cy="${b + 27}" r="20" fill="none" stroke="#c4c6bc"/>`,
            );
          } else {
            const w = 36 + random() * 29,
              h = 40 + random() * 28;
            add(
              `<rect x="${a + 4}" y="${b + 5}" width="${w}" height="${h}" fill="#bfc1b6"/><rect x="${a}" y="${b}" width="${w}" height="${h}" stroke="#a5a99e" fill="url(#roof)"/>`,
            );
          }
        }
    }
  for (let i = -5; i <= 5; i++)
    add(
      `<path d="M-1050 ${210 * i}h2100 M${270 * i} -840v1680" stroke="#c7c5b9" stroke-width="1" stroke-dasharray="8 6"/>`,
    );
  add(
    '<path d="M-900 350 Q-400 178 -230 321 T300 330 T1000 340" fill="none" stroke="#a3c9ca" stroke-width="104"/>',
  );
  add(
    '<path d="M-900 350 Q-400 178 -230 321 T300 330 T1000 340" fill="none" stroke="#bcd9d9" stroke-width="98"/>',
  );
  add(
    '<rect x="38" y="40" width="188" height="116" fill="url(#roof)" stroke="#91988e"/><path d="M48 98H218" stroke="#b9bcb0"/>',
  );
  for (const [x, y, t] of [
    [135, 6, "NORTH ACCESS ROAD"],
    [135, 225, "SERVICE ROAD"],
    [-133, 112, "TANK FARM"],
    [406, 110, "TANKS  04 – 09"],
    [136, -83, "WAREHOUSE 2"],
    [-134, -92, "WEST YARD"],
    [407, -90, "EAST GATE"],
    [135, 175, "WAREHOUSE 3"],
    [-135, 225, "DOCK ROAD"],
    [135, 355, "PAVANA RIVER"],
  ])
    add(
      `<text x="${x}" y="${y}" text-anchor="middle" font-size="10" letter-spacing="1.6" font-weight="600" font-family="Arial,sans-serif" fill="#555d56" stroke="#f6f5eb" stroke-width="3" paint-order="stroke">${t}</text>`,
    );
  return (
    "data:image/svg+xml;charset=utf-8," +
    encodeURIComponent(
      `<svg width="3200" height="2400" viewBox="-800 -600 1600 1200" xmlns="http://www.w3.org/2000/svg"><defs><pattern id="roof" patternUnits="userSpaceOnUse" width="8" height="8"><rect width="8" height="8" fill="#d2d3cb"/><path d="M0 0V8" stroke="#dadbd2" stroke-width="2"/></pattern></defs><rect x="-800" y="-600" width="1600" height="1200" fill="#faf9f3"/><g transform="rotate(-14) translate(-135 -98)">${shapes}</g></svg>`,
    )
  );
}
