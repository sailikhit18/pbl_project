/* Blueprint Designer – isometric 3D icons for the palette.
 *
 * Everything is drawn as SVG from simple boxes, so it needs no image files:
 *   BPIso.furniture(kind)   a piece of furniture, modelled from parts (bed = frame + mattress + pillows …)
 *   BPIso.room(subtypeId)   a cut-away room with its default furniture (placed by the plan engine)
 *   BPIso.opening(kind)     a wall piece with a door, window, archway, entrance or garage door
 * Projection: x right, y down the plan (towards the viewer), z up. We look from the south-east.
 */
(() => {
  "use strict";
  const C = window.BPCatalog, K = window.BPCore;
  if (!C || !K) return;

  const COS = Math.cos(Math.PI / 6), SIN = Math.sin(Math.PI / 6);
  const P = (x, y, z) => [(x - y) * COS, (x + y) * SIN - z];
  const hex = (c) => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
  const shade = (c, f) => `rgb(${hex(c).map((v) => Math.round(Math.min(255, v * f))).join(",")})`;
  const MAT = {
    wood: "#b98a5e", woodDark: "#7d5a3c", oak: "#d2b48c", white: "#f4f1ea", linen: "#ece4d4", fabric: "#7f9a86", fabric2: "#9fb6c4",
    accent: "#c98d6f", steel: "#c7ccd0", dark: "#3f4447", stone: "#d9d4cb", glass: "#a9d3e6", green: "#6f9e5a", green2: "#8bb86f",
    pot: "#c2734c", car: "#c0504d", rubber: "#2f3133", water: "#8fc5dc", books: ["#c0504d", "#5b7fa6", "#d9a441", "#6f9e5a"],
  };
  const box = (x, y, z, w, d, h, color, alpha = 1) => ({ x, y, z, w, d, h, color, alpha });

  /* ---------- furniture parts (local frame: back of the piece along y = 0, front at y = d) ---------- */
  function parts(kind, w, d, h) {
    const legs = (top, inset = 0.15, t = 0.18, color = MAT.woodDark) => [
      box(inset, inset, 0, t, t, top, color), box(w - inset - t, inset, 0, t, t, top, color),
      box(inset, d - inset - t, 0, t, t, top, color), box(w - inset - t, d - inset - t, 0, t, t, top, color)];
    const chair = (x, y, cw, cd, backAt) => {
      const seat = box(x, y, 1.4, cw, cd, 0.25, MAT.oak);
      const back = backAt === "top" ? box(x, y, 1.4, cw, 0.2, 1.4, MAT.woodDark) : backAt === "bottom" ? box(x, y + cd - 0.2, 1.4, cw, 0.2, 1.4, MAT.woodDark)
        : backAt === "left" ? box(x, y, 1.4, 0.2, cd, 1.4, MAT.woodDark) : box(x + cw - 0.2, y, 1.4, 0.2, cd, 1.4, MAT.woodDark);
      return [box(x + 0.1, y + 0.1, 0, cw - 0.2, cd - 0.2, 1.4, MAT.woodDark, 0.9), seat, back];
    };
    switch (kind) {
      case "king-bed": case "queen-bed": case "single-bed": {
        const pillows = w > 4 ? [box(0.4, 0.55, 1.5, w / 2 - 0.6, 1.1, 0.35, MAT.white), box(w / 2 + 0.2, 0.55, 1.5, w / 2 - 0.6, 1.1, 0.35, MAT.white)] : [box(0.4, 0.55, 1.5, w - 0.8, 1.1, 0.35, MAT.white)];
        return [box(0, 0.3, 0, w, d - 0.3, 0.9, MAT.wood), box(0.15, 0.45, 0.9, w - 0.3, d - 0.6, 0.6, MAT.linen), ...pillows,
          box(0.1, d * 0.42, 1.5, w - 0.2, d * 0.56, 0.14, MAT.fabric), box(0, 0, 0, w, 0.35, 3.4, MAT.woodDark)];
      }
      case "crib": return [box(0, 0, 0, w, d, 1.2, MAT.white), box(0.1, 0.1, 1.2, w - 0.2, d - 0.2, 0.35, MAT.linen),
        box(0, 0, 1.2, w, 0.12, 1.8, MAT.white), box(0, d - 0.12, 1.2, w, 0.12, 1.8, MAT.white, 0.85), box(0, 0, 1.2, 0.12, d, 1.8, MAT.white), box(w - 0.12, 0, 1.2, 0.12, d, 1.8, MAT.white, 0.85)];
      case "nightstand": return [box(0, 0, 0, w, d, h, MAT.wood), box(0.1, d - 0.04, 0.9, w - 0.2, 0.04, 0.5, MAT.woodDark), box(w * 0.3, d * 0.3, h, 0.5, 0.5, 0.9, MAT.accent)];
      case "wardrobe": return [box(0, 0, 0, w, d, h, MAT.wood), box(0.06, d - 0.03, 0.2, w / 2 - 0.08, 0.04, h - 0.4, MAT.oak), box(w / 2 + 0.02, d - 0.03, 0.2, w / 2 - 0.08, 0.04, h - 0.4, MAT.oak)];
      case "dresser": return [box(0, 0, 0, w, d, h, MAT.wood), ...[0.3, 1.2, 2.1].map((z) => box(0.1, d - 0.03, z, w - 0.2, 0.04, 0.7, MAT.oak))];
      case "sofa": case "armchair": {
        const n = kind === "sofa" ? 3 : 1, arm = 0.55, cw = (w - 2 * arm) / n;
        return [box(0, 0.7, 0, w, d - 0.7, 1.2, MAT.fabric), box(0, 0, 0, w, 0.75, 2.6, MAT.fabric),
          ...Array.from({ length: n }, (_, i) => box(arm + i * cw + 0.05, 0.8, 1.2, cw - 0.1, d - 0.95, 0.35, MAT.fabric2)),
          box(0, 0.3, 0, arm, d - 0.3, 2.0, MAT.fabric), box(w - arm, 0.3, 0, arm, d - 0.3, 2.0, MAT.fabric)];
      }
      case "coffee-table": return [...legs(1.2), box(0, 0, 1.2, w, d, 0.25, MAT.oak)];
      case "tv-unit": return [box(0, 0, 0, w, d, 1.6, MAT.woodDark), box(w * 0.15, 0.3, 1.6, w * 0.7, 0.15, 2.3, MAT.dark), box(w * 0.45, 0.25, 1.6, w * 0.1, 0.4, 0.2, MAT.dark)];
      case "bookshelf": case "shelves":
        return [box(0, 0, 0, w, d, h, MAT.wood), ...[0.4, 2.2, 4.0].flatMap((z, row) => Array.from({ length: Math.floor((w - 0.3) / 0.45) }, (_, i) =>
          box(0.15 + i * 0.45, d - 0.15, z, 0.35, 0.14, 1.3 - ((i + row) % 3) * 0.2, MAT.books[(i + row) % 4])))];
      case "dining-4": case "dining-6": {
        const n = kind === "dining-6" ? 3 : 2, tx = 1.3, tw = w - 2.6, cd = 1.4, step = (d - 1) / n;
        return [box(tx + 0.3, 0.8, 0, tw - 0.6, d - 1.6, 2.3, MAT.woodDark, 0.9),
          ...Array.from({ length: n }, (_, i) => [...chair(0, 0.5 + i * step + (step - cd) / 2, 1.2, cd, "left"), ...chair(w - 1.2, 0.5 + i * step + (step - cd) / 2, 1.2, cd, "right")]).flat(),
          box(tx, 0.3, 2.3, tw, d - 0.6, 0.25, MAT.oak)];
      }
      case "counter": return [box(0, 0, 0, w, d, 2.8, MAT.white), box(0, 0, 2.8, w, d, 0.2, MAT.stone), box(w * 0.55, 0.4, 2.9, 1.6, 1.1, 0.12, MAT.steel),
        ...Array.from({ length: Math.floor(w / 2) }, (_, i) => box(0.1 + i * 2, d - 0.03, 0.3, 1.8, 0.04, 2.2, MAT.linen))];
      case "island": return [box(0, 0, 0, w, d - 1, 2.8, MAT.fabric2), box(-0.2, -0.2, 2.8, w + 0.4, d - 0.6, 0.22, MAT.stone),
        ...[0.8, w / 2 - 0.5, w - 1.8].map((x) => box(x, d - 0.9, 0, 1, 0.9, 2.1, MAT.woodDark))];
      case "fridge": return [box(0, 0, 0, w, d, h, MAT.steel), box(0.05, d - 0.02, 2.4, w - 0.1, 0.04, 0.05, MAT.dark), box(w - 0.4, d, 2.8, 0.12, 0.1, 1.6, MAT.dark), box(w - 0.4, d, 0.6, 0.12, 0.1, 1.4, MAT.dark)];
      case "stove": return [box(0, 0, 0, w, d, 2.8, MAT.white), box(0, 0, 2.8, w, d, 0.2, MAT.dark),
        ...[[0.3, 0.3], [w / 2 + 0.1, 0.3], [0.3, d / 2 + 0.1], [w / 2 + 0.1, d / 2 + 0.1]].map(([x, y]) => box(x, y, 3, 0.7, 0.6, 0.05, "#6b6f72")), box(0.2, d - 0.03, 0.5, w - 0.4, 0.04, 1.6, MAT.dark, 0.8)];
      case "toilet": return [box(0.15, 0, 0, w - 0.3, 0.7, 2.7, MAT.white), box(0.2, 0.6, 0, w - 0.4, d - 0.7, 1.3, MAT.white), box(0.3, 0.8, 1.3, w - 0.6, d - 1.1, 0.08, "#dfe8ee")];
      case "vanity": return [box(0, 0, 0, w, d, 2.7, MAT.wood), box(0, 0, 2.7, w, d, 0.2, MAT.white), box(w / 2 - 0.6, 0.35, 2.85, 1.2, 0.9, 0.08, MAT.water), box(w / 2 - 0.08, 0.05, 2.9, 0.16, 0.3, 0.6, MAT.steel)];
      case "shower": return [box(0, 0, 0, w, d, 0.25, MAT.white), box(0, 0, 0.25, w, 0.08, h - 0.25, "#e8eef0"), box(0, 0, 0.25, 0.08, d, h - 0.25, "#e8eef0"),
        box(0.5, 0.15, h - 1.2, 0.6, 0.4, 0.15, MAT.steel), box(w - 0.08, 0, 0.25, 0.08, d, h - 0.5, MAT.glass, 0.35), box(0, d - 0.08, 0.25, w, 0.08, h - 0.5, MAT.glass, 0.35)];
      case "bathtub": return [box(0, 0, 0, w, d, 1.9, MAT.white), box(0.3, 0.3, 1.5, w - 0.6, d - 0.6, 0.42, MAT.water)];
      case "washer": return [box(0, 0, 0, w, d, h, MAT.white), box(w * 0.2, d - 0.02, 0.5, w * 0.6, 0.06, w * 0.6, "#9aa3a8"), box(0.2, d - 0.02, h - 0.5, w - 0.4, 0.06, 0.3, MAT.dark)];
      case "desk": return [box(0.1, 0.1, 0, 0.2, d - 0.2, 2.3, MAT.dark), box(w - 0.3, 0.1, 0, 0.2, d - 0.2, 2.3, MAT.dark), box(0, 0, 2.3, w, d, 0.2, MAT.oak),
        box(w * 0.3, 0.2, 2.5, w * 0.4, 0.15, 1.3, MAT.dark), box(w * 0.45, 0.3, 2.5, w * 0.1, 0.2, 0.2, MAT.dark)];
      case "office-chair": return [box(w / 2 - 0.1, d / 2 - 0.1, 0, 0.2, 0.2, 1.5, MAT.dark), box(0.1, 0.1, 0.05, w - 0.2, d - 0.2, 0.12, MAT.dark),
        box(0.15, 0.3, 1.5, w - 0.3, d - 0.45, 0.3, MAT.fabric), box(0.2, 0.15, 1.8, w - 0.4, 0.25, 1.3, MAT.fabric)];
      case "treadmill": return [box(0.2, 0.8, 0, w - 0.4, d - 0.8, 0.6, MAT.dark), box(0.35, 0.9, 0.6, w - 0.7, d - 1.1, 0.05, "#55595c"),
        box(0.1, 0.4, 0, 0.2, 0.3, 4, MAT.steel), box(w - 0.3, 0.4, 0, 0.2, 0.3, 4, MAT.steel), box(0, 0.1, 3.6, w, 0.8, 0.4, MAT.dark)];
      case "car": return [...[[0.2, 2.2], [w - 0.9, 2.2], [0.2, d - 3.6], [w - 0.9, d - 3.6]].map(([x, y]) => box(x, y, 0, 0.7, 1.6, 1.4, MAT.rubber)),
        box(0.3, 0.3, 0.7, w - 0.6, d - 0.6, 1.6, MAT.car), box(0.6, d * 0.3, 2.3, w - 1.2, d * 0.42, 1.5, MAT.glass), box(0.7, d * 0.32, 3.8, w - 1.4, d * 0.38, 0.1, MAT.car)];
      case "outdoor-table": return [...legs(2.2, 0.4, 0.2, MAT.steel), box(0, 0, 2.2, w, d, 0.15, MAT.white), box(w / 2 - 0.08, d / 2 - 0.08, 2.35, 0.16, 0.16, 3.2, MAT.steel),
        box(-0.6, -0.6, 5.5, w + 1.2, d + 1.2, 0.3, MAT.accent)];
      case "lounger": return [box(0.1, 0.1, 0, w - 0.2, d - 0.2, 0.9, MAT.steel), box(0, 1.8, 0.9, w, d - 1.8, 0.35, MAT.white), box(0, 0, 0.9, w, 1.9, 1.6, MAT.white)];
      case "plant": return [box(w * 0.2, d * 0.2, 0, w * 0.6, d * 0.6, 1.3, MAT.pot), box(-0.1, -0.1, 1.3, w + 0.2, d + 0.2, 1.4, MAT.green), box(w * 0.15, d * 0.15, 2.7, w * 0.7, d * 0.7, 1.1, MAT.green2)];
      case "rug": return [box(0, 0, 0, w, d, 0.06, MAT.accent)];
      case "sectional": return [box(0, 0.7, 0, w, 2.3, 1.2, MAT.fabric), box(0, 0, 0, w, 0.75, 2.6, MAT.fabric), box(w - 3, 3, 0, 3, d - 3, 1.2, MAT.fabric),
        box(w - 0.75, 0, 0, 0.75, d, 2.6, MAT.fabric), box(0, 0.3, 0, 0.55, 2.7, 2, MAT.fabric),
        ...[0.6, 2.6, 4.6].map((x) => box(x, 0.8, 1.2, 1.9, 2.05, 0.35, MAT.fabric2)), box(w - 2.9, 3.1, 1.2, 2.05, d - 3.3, 0.35, MAT.fabric2)];
      case "sliding-wardrobe": return [box(0, 0, 0, w, d, h, MAT.wood), box(0.06, d - 0.06, 0.2, w * 0.55, 0.05, h - 0.4, MAT.glass, 0.7), box(w * 0.42, d - 0.02, 0.2, w * 0.55, 0.05, h - 0.4, MAT.oak)];
      case "study-set": return [box(0.1, 0.1, 0, 0.2, 1.8, 2.3, MAT.dark), box(w - 0.3, 0.1, 0, 0.2, 1.8, 2.3, MAT.dark), box(0, 0, 2.3, w, 2, 0.2, MAT.oak),
        box(w * 0.3, 0.2, 2.5, w * 0.4, 0.15, 1.2, MAT.dark), box(w / 2 - 0.1, 2.9, 0, 0.2, 0.2, 1.5, MAT.dark), box(w / 2 - 0.8, 2.3, 1.5, 1.6, 1.5, 0.3, MAT.fabric), box(w / 2 - 0.7, 3.6, 1.8, 1.4, 0.25, 1.3, MAT.fabric)];
      case "l-counter": return [box(0, 0, 0, w, 2, 2.8, MAT.white), box(0, 2, 0, 2, d - 2, 2.8, MAT.white), box(0, 0, 2.8, w, 2, 0.2, MAT.stone), box(0, 2, 2.8, 2, d - 2, 0.2, MAT.stone),
        box(w * 0.55, 0.4, 2.9, 1.6, 1.1, 0.12, MAT.steel), box(0.4, d - 2.4, 2.95, 1.2, 1.6, 0.05, MAT.dark)];
      case "u-counter": return [box(0, 0, 0, w, 2, 2.8, MAT.white), box(0, 2, 0, 2, d - 2, 2.8, MAT.white), box(w - 2, 2, 0, 2, d - 2, 2.8, MAT.white),
        box(0, 0, 2.8, w, 2, 0.2, MAT.stone), box(0, 2, 2.8, 2, d - 2, 0.2, MAT.stone), box(w - 2, 2, 2.8, 2, d - 2, 0.2, MAT.stone), box(w / 2 - 0.8, 0.4, 2.9, 1.6, 1.1, 0.12, MAT.steel)];
      case "sink": return [box(0, 0, 0, w, d, 2.8, MAT.white), box(0, 0, 2.8, w, d, 0.2, MAT.stone), box(0.4, 0.35, 2.9, w - 0.8, d - 0.7, 0.12, MAT.steel), box(w / 2 - 0.08, 0.05, 2.95, 0.16, 0.3, 0.9, MAT.steel)];

      case "console-table": case "bar-counter": case "dining-8": {
        const pieces=[...legs(h-.18),box(0,0,h-.18,w,d,.18,MAT.oak)];
        if(kind==="dining-8")for(let i=0;i<4;i++)for(const y of [0,d-.8])pieces.push(...chair(i*w/4+.2,y,1.2,.8,y===0?"top":"bottom"));
        return pieces;
      }
      case "bunk-bed": return [...legs(h,.08,.16),... [.65,h-.6].map(z=>box(.15,.15,z,w-.3,d-.3,.45,MAT.linen)),box(.12,.12,h-.3,.14,d-.24,.3,MAT.oak)];
      case "recliner": case "sofa-bed": return [box(.08,.1,.2,w-.16,d-.2,h*.4,MAT.fabric),box(0,0,.2,w,.45,h-.2,MAT.fabric2),box(0,.35,.4,.32,d-.4,h*.53,MAT.fabric2),box(w-.32,.35,.4,.32,d-.4,h*.53,MAT.fabric2)];
      case "exec-desk": return [...legs(h-.15),box(0,0,h-.15,w,d*.42,.15,MAT.oak),box(0,d*.42,h-.15,w*.34,d*.58,.15,MAT.oak)];
      case "jhula-swing": return [box(0,0,h-.2,w,d,.2,MAT.wood),...legs(h-.2,.15,.09),box(.22,.28,1.5,w-.44,d-.56,.3,MAT.fabric),box(.22,.28,1.7,w-.44,.14,.85,MAT.wood)];
      case "double-vanity": case "utility-sink": return [box(0,0,0,w,d,h-.15,MAT.wood),box(0,0,h-.15,w,d,.15,MAT.stone),...Array.from({length:kind==="double-vanity"?2:1},(_,i)=>box(.2+i*w/2,d*.2,h,w*(kind==="double-vanity"?.4:.75),d*.6,.05,MAT.steel))];
      case "coat-stand": return [box(0,0,0,w,d,.13,MAT.oak),box(w*.45,d*.45,.13,w*.1,d*.1,h-.13,MAT.wood),box(0,d*.43,h*.85,w,.12,.12,MAT.wood)];
      case "patio-lounger-set": return [...chair(0,0,w*.32,d*.38,"top"),...chair(w*.68,d*.6,w*.32,d*.38,"bottom"),box(w*.38,d*.38,0,w*.24,d*.24,1.4,MAT.oak)];
      case "bike-parking": return [box(w*.25,0,0,w*.5,d*.24,1.8,MAT.rubber),box(w*.25,d*.74,0,w*.5,d*.24,1.8,MAT.rubber),box(.1,d*.16,1.25,w-.2,d*.65,.9,MAT.car),box(w*.2,d*.39,2,w*.6,d*.37,.4,MAT.dark),box(w*.42,.4,1.7,w*.16,.16,1.7,MAT.steel),box(0,.4,h-.15,w,.16,.15,MAT.dark)];
      case "dishwasher": case "chimney-hood": return [box(0,0,0,w,d,h,MAT.steel),box(.12,d-.08,h*.7,w-.24,.12,.16,MAT.dark)];
      case "puja-altar": return [box(0,0,0,w,d,h*.35,MAT.oak),box(0,0,h*.35,w,.15,h*.65,MAT.woodDark),box(0,0,h-.18,w,d,.18,MAT.oak),box(.25,.2,h*.38,w-.5,d-.4,.2,MAT.accent)];
      case "shoe-rack": case "sideboard": case "filing-cabinet": case "linen-tower": return [box(0,0,0,w,d,h,MAT.wood),...Array.from({length:3},(_,i)=>box(.08,d-.04,i*h/3+.08,w-.16,.08,h/3-.15,MAT.oak)),...Array.from({length:3},(_,i)=>box(w*.35,d+.02,(i+.75)*h/3,w*.3,.08,.07,MAT.steel))];

      default: return [box(0, 0, 0, w, d, h || 2.5, MAT.oak)];
    }
  }
  // Put a piece's parts into plan coordinates, turned so its back faces `back`
  function placeParts(f, def) {
    const turned = f.back === "left" || f.back === "right";
    const lw = turned ? f.h : f.w, ld = turned ? f.w : f.h; // local width/depth (furniture rect h = plan depth)
    return parts(f.kind, lw, ld, def?.h || 2.5).map((b) => {
      let x, y, w, d;
      if (f.back === "bottom") { x = lw - b.x - b.w; y = ld - b.y - b.d; w = b.w; d = b.d; }
      else if (f.back === "left") { x = b.y; y = lw - b.x - b.w; w = b.d; d = b.w; }
      else if (f.back === "right") { x = ld - b.y - b.d; y = b.x; w = b.d; d = b.w; }
      else { x = b.x; y = b.y; w = b.w; d = b.d; }
      return { ...b, x: f.x + x, y: f.y + y, w, d };
    });
  }

  /* ---------- SVG out ---------- */
  function svg(boxes, { label = "", pad = 1.5 } = {}) {
    const order = boxes.map((b, i) => ({ b, i, key: b.floor ? -1e9 : (b.x + b.w / 2) + (b.y + b.d / 2) + b.z * 0.02 + i * 1e-6 }))
      .sort((p, q) => p.key - q.key).map((o) => o.b);
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    const poly = (pts, fill, alpha) => {
      const xy = pts.map(([x, y, z]) => P(x, y, z));
      xy.forEach(([a, b]) => { minX = Math.min(minX, a); maxX = Math.max(maxX, a); minY = Math.min(minY, b); maxY = Math.max(maxY, b); });
      return `<polygon points="${xy.map(([a, b]) => `${a.toFixed(2)},${b.toFixed(2)}`).join(" ")}" fill="${fill}"${alpha < 1 ? ` fill-opacity="${alpha}"` : ""} stroke="${shade(b0(fill), 0.7)}" stroke-width="0.06" stroke-opacity="${alpha < 1 ? 0.5 : 0.35}" stroke-linejoin="round"/>`;
    };
    const b0 = (fill) => (fill.startsWith("#") ? fill : "#888888");
    const body = order.map((b) => {
      const { x, y, z, w, d, h, color, alpha } = b;
      return poly([[x, y + d, z], [x + w, y + d, z], [x + w, y + d, z + h], [x, y + d, z + h]], shade(color, 0.8), alpha)
        + poly([[x + w, y, z], [x + w, y + d, z], [x + w, y + d, z + h], [x + w, y, z + h]], shade(color, 0.64), alpha)
        + poly([[x, y, z + h], [x + w, y, z + h], [x + w, y + d, z + h], [x, y + d, z + h]], shade(color, 1.04), alpha);
    }).join("");
    const vb = [minX - pad, minY - pad, maxX - minX + 2 * pad, maxY - minY + 2 * pad].map((v) => v.toFixed(2)).join(" ");
    return `<svg class="iso" viewBox="${vb}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${label}" xmlns="http://www.w3.org/2000/svg">${body}</svg>`;
  }

  const FLOOR = { bedroom: "#e7dcef", bathroom: "#d6e9ec", kitchen: "#f1e4cc", living: "#dde9d5", dining: "#efe1c6", work: "#dde1f0", utility: "#e8e6dc",
    circulation: "#efebe0", leisure: "#f0dada", outdoor: "#cfe3c2", garage: "#dedcd3" };
  const cache = new Map();
  const memo = (key, make) => { if (!cache.has(key)) cache.set(key, make()); return cache.get(key); };

  function furniture(kind) {
    return memo(`f:${kind}`, () => {
      const def = C.FURNITURE_BY_ID[kind] || { w: 2, d: 2, h: 2 };
      return svg(placeParts({ kind, x: 0, y: 0, w: def.w, h: def.d, back: "top" }, def), { label: def.label || kind, pad: 0.6 });
    });
  }
  function room(subtypeId) {
    return memo(`r:${subtypeId}`, () => {
      const sub = C.SUBTYPES[subtypeId];
      const cat = sub.category;
      const r = K.makeRoom(subtypeId, 0, 0, sub.size[0], sub.size[1]);
      const W = r.w * K.FT, H = r.h * K.FT;
      const wallH = 2.6, t = 0.35;
      const outdoor = Boolean(sub.outdoor);
      const boxes = [{ ...box(0, 0, -0.4, W, H, 0.4, FLOOR[cat] || "#eeeeee"), floor: true }];
      if (!outdoor) boxes.push(box(-t, -t, -0.4, W + t, t, wallH + 0.4, "#fbfaf6"), box(-t, 0, -0.4, t, H, wallH + 0.4, "#fbfaf6"));
      else boxes.push(box(0, 0, -0.4, W, 0.25, 0.9, MAT.green), box(0, 0, -0.4, 0.25, H, 0.9, MAT.green));
      let items = [];
      try { items = K.furnishRoom(r, [r]); } catch { items = []; }
      if (subtypeId === "hallway" || subtypeId === "foyer") items = [{ kind: "rug", x: W * 0.2, y: H * 0.2, w: W * 0.6, h: H * 0.6, back: "top" }];
      if (subtypeId === "staircase") boxes.push(...Array.from({ length: 6 }, (_, i) => box(0.4, H - (i + 1) * (H - 0.8) / 6 - 0.4, 0, W - 0.8, (H - 0.8) / 6, (i + 1) * 0.55, MAT.oak)));
      if (subtypeId === "garden" || subtypeId === "courtyard") items.push({ kind: "plant", x: W - 2.2, y: H - 2.2, w: 1.5, h: 1.5, back: "top" }, { kind: "plant", x: 1, y: H - 2.4, w: 1.5, h: 1.5, back: "top" });
      items.forEach((f) => boxes.push(...placeParts(f, C.FURNITURE_BY_ID[f.kind])));
      return svg(boxes, { label: sub.label, pad: 0.8 });
    });
  }
  function opening(kind) {
    return memo(`o:${kind}`, () => {
      const wall = "#f4f1ea", T = 0.6, H = 7.5;
      const L = kind === "bi-fold-door" ? 10 : 8;
      const b = [];
      const span = { door: [2.5, 3, 6.8], "double-door": [1, 6, 6.8], "sliding-door": [1.5, 5, 6.8], entrance: [2.2, 3.6, 7], window: [2, 4, 0], "bay-window": [1.5, 5, 0], opening: [1.5, 5, 7], "garage-door": [0.5, 7, 6.5] }[kind] || [(L - C.OPENING_TYPES[kind].width) / 2, C.OPENING_TYPES[kind].width, 6.8];
      const [a, w, top] = span;
      if (kind === "garage-door") { b.push(box(0, 0, 0, L, T, H, wall), box(a, T, 0.1, w, 0.12, top, "#cfd3d1")); for (let i = 1; i < 5; i++) b.push(box(a, T + 0.1, i * 1.3, w, 0.05, 0.08, "#9aa19d")); }
      else if (kind === "bay-window") { b.push(box(0, 0, 0, L, T, 3, wall), box(0, 0, 6.5, L, T, 1, wall), box(0, 0, 3, a, T, 3.5, wall), box(a + w, 0, 3, L - a - w, T, 3.5, wall),
        box(a, T, 2.4, w, 1.4, 0.6, MAT.white), box(a + 0.1, T + 1.2, 3, w - 0.2, 0.2, 3.3, MAT.glass, 0.6), box(a, T, 3, 0.2, 1.4, 3.3, MAT.glass, 0.6), box(a + w - 0.2, T, 3, 0.2, 1.4, 3.3, MAT.glass, 0.6), box(a, T, 6.3, w, 1.4, 0.25, MAT.white)); }
      else if (K.isWindow(kind)) { b.push(box(0, 0, 0, L, T, 3, wall), box(0, 0, 6.5, L, T, 1, wall), box(0, 0, 3, a, T, 3.5, wall), box(a + w, 0, 3, L - a - w, T, 3.5, wall), box(a, 0.15, 3, w, 0.3, 3.5, MAT.glass, 0.6), box(a - 0.15, T, 2.85, w + 0.3, 0.35, 0.15, MAT.white)); }
      else {
        b.push(box(0, 0, 0, a, T, H, wall), box(a + w, 0, 0, L - a - w, T, H, wall), box(a, 0, top, w, T, H - top, wall));
        if (kind === "door" || kind === "service-door") b.push(box(a + 0.1, 0.2, 0, 0.18, 2.6, top - 0.1, MAT.oak));
        if (kind === "double-door") b.push(box(a + 0.1, 0.2, 0, 0.18, 2.6, top - 0.1, MAT.oak), box(a + w - 0.28, 0.2, 0, 0.18, 2.6, top - 0.1, MAT.oak));
        if (["sliding-door", "pocket-door", "french-door", "bi-fold-door"].includes(kind)) b.push(box(a + 0.1, 0.12, 0, w * 0.55, 0.12, top - 0.1, MAT.glass, 0.6), box(a + w * 0.4, 0.3, 0, w * 0.55, 0.12, top - 0.1, MAT.glass, 0.6));
        if (kind === "entrance") b.push(box(a + 0.1, 0.15, 0, w - 0.2, 0.25, top - 0.1, "#c0703c"), box(a + w - 0.7, 0.4, 3.2, 0.15, 0.2, 0.6, "#e8c26a"));
        if (kind === "opening") b.push(box(a, 0, top - 0.3, w, T, 0.3, "#e2ddd2"));
      }
      b.unshift({ ...box(-0.5, -1, -0.3, L + 1, T + 3, 0.3, "#e6e1d4"), floor: true });
      return svg(b, { label: C.OPENING_TYPES[kind]?.label || kind, pad: 0.5 });
    });
  }

// Build a cutaway from the same room, opening and furniture geometry used by the editor.
  function plan(project, label) {
    const { width, length } = project.requirements;
    const scale = Math.max(width, length);
    const wallHeight = Math.min(4, Math.max(2, scale * .068));
    const thickness = .32;
    const boxes = [{ ...box(0, 0, -.9, width, length, .48, "#839789"), floor: true }];
    const rooms = project.rooms;
    const segments = new Map();
    for (const room of rooms) {
      for (const opening of room.openings) {
        const s = K.openingSegment(room, opening);
        const key = s.orient + s.line;
        if (!segments.has(key)) segments.set(key, []);
        segments.get(key).push({ ...s, kind: opening.kind });
      }
    }
    for (const room of rooms) {
      const r = K.ftRect(room);
      boxes.push({ ...box(r.x, r.y, -.38, r.w, r.h, .38, FLOOR[C.categoryOf(room)] || "#eeeeee"), floor: true });
      if (K.isOutdoor(room)) continue;
      for (const side of K.SIDES) {
        const e = K.edge(room, side);
        const cuts = (segments.get(e.orient + e.line) || []).filter(s => s.b > e.a && s.a < e.b).sort((a,b) => a.a-b.a);
        const foreground = side === "bottom" || side === "right";
        const inward = foreground ? -thickness : 0;
        const h = foreground ? wallHeight * .58 : wallHeight;
        const wall = (a, b, z, height, color, alpha) => {
          if (b <= a) return;
          boxes.push(e.orient === "h"
            ? box(a, e.line + inward, z, b-a, thickness, height, color, alpha)
            : box(e.line + inward, a, z, thickness, b-a, height, color, alpha));
        };
        let pos = e.a;
        for (const cut of cuts) {
          const a = Math.max(pos, cut.a), b = Math.min(e.b, cut.b);
          if (b <= a) continue;
          wall(pos, a, 0, h, "#f7f3e8");
          if (K.isWindow(cut.kind)) {
            wall(a, b, 0, h*.33, "#f7f3e8");
            wall(a, b, h*.33, h*.62, "#7eb7c4", .75);
          } else if (cut.kind === "entrance") {
            wall(a, b, 0, .16, "#b77b48");
          }
          pos = b;
        }
        wall(pos, e.b, 0, h, "#f7f3e8");
      }
    }
    for (const f of project.furniture) boxes.push(...placeParts(f, C.FURNITURE_BY_ID[f.kind]));
    return svg(boxes, { label, pad: scale * .055 }).replace('class="iso"', 'class="template-svg"');
  }


  // Parts of a furniture item in its own rectangle (0..w, 0..h, before f.angle is applied) – used by the 3D viewer
  const parts3d = (f) => placeParts({ ...f, x: 0, y: 0 }, C.FURNITURE_BY_ID[f.kind]);
  function placedFurniture(f) {
    const key = [f.kind, f.w, f.h, f.back].join(":");
    return memo("placed:" + key, () => svg(parts3d(f), { label: C.FURNITURE_BY_ID[f.kind]?.label || "Furniture", pad: .12 }));
  }
  window.BPIso = { placedFurniture, plan, parts3d, MAT, furniture, room, opening, category: (catId) => room(C.ROOM_CATEGORIES.find((c) => c.id === catId).subtypes[0].id) };
})();
