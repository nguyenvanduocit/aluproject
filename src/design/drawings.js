// 2D manufacturing drawings for plate parts: SVG (to look at / print 1:1) and DXF (laser / CNC).
// Plate definitions come from assembly.js: { id, name, t, material, outline: [[u,v]...], holes: [{u,v,d,label}] }.

const f1 = (x) => (Math.round(x * 10) / 10).toString();

function bbox(def) {
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
  for (const [u, v] of def.outline) {
    minU = Math.min(minU, u); maxU = Math.max(maxU, u); minV = Math.min(minV, v); maxV = Math.max(maxV, v);
  }
  return { minU, maxU, minV, maxV, w: maxU - minU, h: maxV - minV };
}

/** Group holes with the same diameter + label for the hole table. */
function holeTable(def) {
  const map = new Map();
  def.holes.forEach((h, i) => {
    const key = `${h.d}|${h.label ?? ''}`;
    const e = map.get(key) ?? { d: h.d, label: h.label ?? '', items: [] };
    e.items.push({ i: i + 1, u: h.u, v: h.v });
    map.set(key, e);
  });
  return [...map.values()];
}

/**
 * SVG drawing in millimetres (1 user unit = 1 mm, prints 1:1 at 100 %).
 * v is drawn upward (SVG y = −v). Origin cross marks the assembly reference (module centre / axle).
 */
export function plateToSVG(def) {
  const b = bbox(def);
  const pad = 30;
  const tableRows = def.holes.length + (def.cutouts?.length ?? 0) + (def.sideHoles?.length ?? 0) + 6;
  const tableH = tableRows * 6 + 10;
  const W = Math.max(b.w + 2 * pad + 20, 230);
  const H = b.h + 2 * pad + tableH + 25;
  const x0 = pad + 10 - b.minU;
  const y0 = pad + 18 + b.maxV;
  const X = (u) => x0 + u;
  const Yy = (v) => y0 - v;
  const out = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${f1(W)}mm" height="${f1(H)}mm" viewBox="0 0 ${f1(W)} ${f1(H)}" font-family="Helvetica, Arial, sans-serif">`);
  out.push(`<rect x="0" y="0" width="${f1(W)}" height="${f1(H)}" fill="#fff"/>`);
  out.push(`<text x="5" y="9" font-size="5" font-weight="bold">${esc(def.name)}</text>`);
  out.push(`<text x="5" y="15" font-size="3.4">${esc(def.material ?? "")}${String(def.material ?? "").includes("dày") ? "" : ` · dày ${def.t} mm`} · đơn vị mm · tỉ lệ 1:1</text>`);
  // outline
  out.push(`<path d="M ${def.outline.map(([u, v]) => `${f1(X(u))} ${f1(Yy(v))}`).join(' L ')} Z" fill="#eef2f7" stroke="#111" stroke-width="0.35"/>`);
  // holes + centre marks + numbers
  def.holes.forEach((h, i) => {
    const cx = X(h.u), cy = Yy(h.v);
    out.push(`<circle cx="${f1(cx)}" cy="${f1(cy)}" r="${f1(h.d / 2)}" fill="#fff" stroke="#111" stroke-width="0.3"/>`);
    const m = h.d / 2 + 1.5;
    out.push(`<path d="M ${f1(cx - m)} ${f1(cy)} H ${f1(cx + m)} M ${f1(cx)} ${f1(cy - m)} V ${f1(cy + m)}" stroke="#d00" stroke-width="0.15"/>`);
    out.push(`<text x="${f1(cx + h.d / 2 + 0.8)}" y="${f1(cy - h.d / 2 - 0.5)}" font-size="2.6" fill="#1d4ed8">${i + 1}</text>`);
  });
  for (const c of def.cutouts ?? []) {
    out.push(`<rect x="${f1(X(c.u - c.w / 2))}" y="${f1(Yy(c.v + c.h / 2))}" width="${f1(c.w)}" height="${f1(c.h)}" fill="#fff" stroke="#111" stroke-width="0.3"/>`);
  }
  // origin
  out.push(`<path d="M ${f1(X(-6))} ${f1(Yy(0))} H ${f1(X(6))} M ${f1(X(0))} ${f1(Yy(-6))} V ${f1(Yy(6))}" stroke="#16a34a" stroke-width="0.25"/>`);
  // overall dimensions
  const dimY = Yy(b.minV) + 10;
  out.push(dimLine(X(b.minU), dimY, X(b.maxU), dimY, `${f1(b.w)}`));
  const dimX = X(b.maxU) + 10;
  out.push(dimLineV(dimX, Yy(b.maxV), Yy(b.minV), `${f1(b.h)}`));
  // hole table
  let ty = Yy(b.minV) + 22;
  out.push(`<text x="5" y="${f1(ty)}" font-size="3.4" font-weight="bold">Bảng lỗ (toạ độ tính từ gốc xanh lá: u ngang, v dọc)</text>`);
  ty += 6;
  for (const row of holeTable(def)) {
    const coords = row.items.map((it) => `#${it.i} (${f1(it.u)}, ${f1(it.v)})`).join('  ');
    out.push(`<text x="5" y="${f1(ty)}" font-size="3">Ø${row.d} — ${esc(row.label)}: ${coords}</text>`);
    ty += 5.2;
  }
  for (const c of def.cutouts ?? []) {
    out.push(`<text x="5" y="${f1(ty)}" font-size="3">Lỗ chữ nhật ${f1(c.w)}×${f1(c.h)} — ${esc(c.label ?? '')}: tâm (${f1(c.u)}, ${f1(c.v)})</text>`);
    ty += 5.2;
  }
  if (def.sideHoles) {
    for (const sh of def.sideHoles) {
      out.push(`<text x="5" y="${f1(ty)}" font-size="3">Lỗ mặt bên Ø${sh.d} — ${esc(sh.label)}: ${esc(sh.where ?? `cao ${sh.y}, lệch ${sh.z}`)}</text>`);
      ty += 5.2;
    }
  }
  if (def.note) { out.push(`<text x="5" y="${f1(ty)}" font-size="3" fill="#b45309">${esc(def.note)}</text>`); ty += 5.2; }
  out.push(`<text x="5" y="${f1(ty + 2)}" font-size="2.6" fill="#666">Bavia cạnh 0.5×45°. Dung sai chung ±0.2 mm. Sinh từ src/design/spec.js — sửa thông số ở đó rồi xuất lại.</text>`);
  out.push('</svg>');
  return out.join('\n');
}

function dimLine(x1, y, x2, _y2, text) {
  const a = 1.6;
  return `<g stroke="#333" stroke-width="0.2" fill="#333">
<path d="M ${f1(x1)} ${f1(y - 6)} V ${f1(y + 1.5)} M ${f1(x2)} ${f1(y - 6)} V ${f1(y + 1.5)} M ${f1(x1)} ${f1(y)} H ${f1(x2)}"/>
<path d="M ${f1(x1)} ${f1(y)} l ${a} -0.6 v 1.2 Z M ${f1(x2)} ${f1(y)} l -${a} -0.6 v 1.2 Z"/>
<text x="${f1((x1 + x2) / 2)}" y="${f1(y - 1)}" font-size="3.4" text-anchor="middle" stroke="none">${text}</text></g>`;
}
function dimLineV(x, y1, y2, text) {
  const a = 1.6;
  return `<g stroke="#333" stroke-width="0.2" fill="#333">
<path d="M ${f1(x - 6)} ${f1(y1)} H ${f1(x + 1.5)} M ${f1(x - 6)} ${f1(y2)} H ${f1(x + 1.5)} M ${f1(x)} ${f1(y1)} V ${f1(y2)}"/>
<path d="M ${f1(x)} ${f1(y1)} l -0.6 ${a} h 1.2 Z M ${f1(x)} ${f1(y2)} l -0.6 -${a} h 1.2 Z"/>
<text x="${f1(x + 2)}" y="${f1((y1 + y2) / 2)}" font-size="3.4" stroke="none">${text}</text></g>`;
}
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

/** Minimal ASCII DXF (R12): outline as closed POLYLINE on layer CUT, holes as CIRCLE on layer HOLES. */
export function plateToDXF(def) {
  const L = [];
  const p = (...xs) => L.push(...xs.map(String));
  p(0, 'SECTION', 2, 'HEADER', 9, '$INSUNITS', 70, 4, 0, 'ENDSEC');
  p(0, 'SECTION', 2, 'ENTITIES');
  p(0, 'POLYLINE', 8, 'CUT', 66, 1, 70, 1);
  for (const [u, v] of def.outline) p(0, 'VERTEX', 8, 'CUT', 10, u.toFixed(4), 20, v.toFixed(4));
  p(0, 'SEQEND', 8, 'CUT');
  for (const c of def.cutouts ?? []) {
    p(0, 'POLYLINE', 8, 'CUT', 66, 1, 70, 1);
    for (const [u, v] of [[c.u - c.w / 2, c.v - c.h / 2], [c.u + c.w / 2, c.v - c.h / 2], [c.u + c.w / 2, c.v + c.h / 2], [c.u - c.w / 2, c.v + c.h / 2]]) p(0, 'VERTEX', 8, 'CUT', 10, u.toFixed(4), 20, v.toFixed(4));
    p(0, 'SEQEND', 8, 'CUT');
  }
  for (const h of def.holes) p(0, 'CIRCLE', 8, 'HOLES', 10, h.u.toFixed(4), 20, h.v.toFixed(4), 40, (h.d / 2).toFixed(4));
  p(0, 'TEXT', 8, 'NOTES', 10, 0, 20, (Math.min(...def.outline.map((o) => o[1])) - 8).toFixed(2), 40, 3, 1, `${def.name} t=${def.t}`);
  p(0, 'ENDSEC', 0, 'EOF');
  return L.join('\n');
}
