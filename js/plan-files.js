/* Shared plan graphics and offline file handling. */
(() => {
  "use strict";
  const K = window.BPCore, C = window.BPCatalog;
  const swingKinds = new Set(["door", "double-door", "entrance", "french-door", "service-door"]);
  const palette = { bedroom:"#e8e1ed", bathroom:"#deebea", kitchen:"#f0e7d6", living:"#e2ebdc", dining:"#efe6d3", work:"#e3e6f0", utility:"#ecebe3", circulation:"#f6f4ec", leisure:"#f1e3e3", outdoor:"#dce8d5", garage:"#e9e8df" };
  const escape = (value) => String(value).replace(/[&<>"']/g, (c) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"})[c]);
  const theme = (blueprint) => blueprint
    ? {paper:"#102d4d", room:"#173c62", ink:"#c2e0fa", glass:"#80d5f8", fixture:"#235380"}
    : {paper:"#faf9f2", ink:"#52685d", glass:"#28748c", fixture:"#cec4ad"};

  function doorLeaves(o) {
    if (!swingKinds.has(o.kind)) return [];
    if (o.kind === "double-door" || o.kind === "french-door") return [[0, 1, o.width / 2], [o.width, -1, o.width / 2]];
    return o.swing === "right" ? [[o.width, -1, o.width]] : [[0, 1, o.width]];
  }

  function swingNormal(o) {
    const inward = o.side === "bottom" || o.side === "left" ? -1 : 1;
    return o.kind === "double-door" && o.swing === "right" ? -inward : inward;
  }
  function fixtureCorners(f) {
    const radians = (f.angle || 0) * Math.PI / 180;
    const cos = Math.cos(radians), sin = Math.sin(radians);
    return [[-f.w,-f.h],[f.w,-f.h],[f.w,f.h],[-f.w,f.h]].map(([x,y]) =>
      [f.x + (f.w + x*cos-y*sin)/2, f.y + (f.h + x*sin+y*cos)/2]);
  }
  function openingGraphics(room, o, colors) {
    const {a, line, orient} = K.openingSegment(room, o);
    const w = o.width;
    const rotation = orient === "v" ? " rotate(90)" : "";
    const reverse = swingNormal(o) < 0 ? " scale(1 -1)" : "";
    let marks = doorLeaves(o).map(([hinge, direction, length]) =>
      '<path transform="translate('+hinge+' 0) scale('+direction+' 1)" d="M0 0v'+length+' M'+length+' 0A'+length+' '+length+' 0 0 1 0 '+length+'"/>').join("");
    if (K.isWindow(o.kind)) marks = o.kind === "bay-window"
      ? '<path stroke="'+colors.glass+'" d="M0 0l'+w/4+' -0.8h'+w/2+'l'+w/4+' 0.8M0 0h'+w+'"/>'
      : '<path stroke="'+colors.glass+'" d="M0 -.13h'+w+'M0 .13h'+w+'"/>';
    if (o.kind === "sliding-door" || o.kind === "pocket-door") marks = '<path d="M0 -.12h'+w*.65+'M'+w*.35+' .12h'+w*.65+'"/>';
    if (o.kind === "bi-fold-door") marks = '<path d="M0 0l'+w/4+' .35 '+w/4+' -.35 '+w/4+' .35 '+w/4+' -.35"/>';
    return '<g transform="translate('+(orient === "h" ? a+" "+line : line+" "+a)+')'+rotation+reverse+'" fill="none" stroke="'+colors.ink+'" stroke-width=".10"><path d="M0 0h'+w+'" stroke="'+colors.paper+'" stroke-width=".9"/><path d="M0 -.45v.9M'+w+' -.45v.9"/>'+marks+'</g>';
  }

  function furnitureShape(f, color, ink) {
    const {w,h} = f;
    let path = "";
    if (f.kind === "sectional" || f.kind === "l-counter") path = "M0 0H"+w+"V"+h/3+"H"+w/3+"V"+h+"H0Z";
    if (f.kind === "u-counter") path = "M0 0H"+w+"V"+h+"H"+w*.75+"V"+h*.35+"H"+w*.25+"V"+h+"H0Z";
    if (f.kind === "study-set") path = "M0 0H"+w+"V"+h/2+"H0ZM"+w*.28+" "+h*.58+"H"+w*.72+"V"+h+"H"+w*.28+"Z";
    const shape = path ? '<path d="'+path+'"/>' : '<rect width="'+w+'" height="'+h+'" rx=".12"/>';
    return '<svg class="fixture-symbol" viewBox="0 0 '+w+' '+h+'" width="'+w+'" height="'+h+'" aria-hidden="true"><g fill="'+color+'" stroke="'+ink+'" stroke-width=".12">'+shape+'</g></svg>';
  }

  function planSVG(project, {blueprint = false, dimensions = true, furniture = true} = {}) {
    const {width:w, length:h} = project.requirements;
    const colors = theme(blueprint);
    const rooms = project.rooms.map(K.normalizeRoom);
    const walls = rooms.map((room) => {
      const r = K.ftRect(room);
      return '<rect x="'+r.x+'" y="'+r.y+'" width="'+r.w+'" height="'+r.h+'" fill="'+(colors.room || palette[C.categoryOf(room)] || "#ecebe3")+'" stroke="'+colors.ink+'" stroke-width=".42"/>';
    }).join("");
    const openings = rooms.flatMap((room) => room.openings.map((o) => openingGraphics(room,o,colors))).join("");
    const fixtures = furniture ? (project.furniture || []).map((f) => '<g transform="translate('+f.x+' '+f.y+') rotate('+(f.angle || 0)+' '+f.w/2+' '+f.h/2+')">'+furnitureShape(f,colors.fixture,colors.ink)+'</g>').join("") : "";
    const labels = rooms.map((room) => {
      const {x,y,w,h} = K.ftRect(room);
      const size = Math.min(1.25, w / Math.max(5, room.name.length * .65), h / 3);
      return '<text x="'+(x+w/2)+'" y="'+(y+size*1.35)+'" font-size="'+size+'" text-anchor="middle" fill="'+colors.ink+'">'+escape(room.name)+'<tspan x="'+(x+w/2)+'" dy="1.2em">'+w+'′ × '+h+'′ · '+(w*h)+' sq ft</tspan></text>';
    }).join("");
    const dims = dimensions ? '<g stroke="'+colors.ink+'" stroke-width=".10"><path d="M0 -2H'+w+' M0 -2.6v1.2 M'+w+' -2.6v1.2 M'+(w+2)+' 0v'+h+' M'+(w+1.4)+' 0h1.2 M'+(w+1.4)+' '+h+'h1.2"/></g><g font-size="1.4" text-anchor="middle" fill="'+colors.ink+'"><text x="'+w/2+'" y="-2.4">'+w+' ft</text><text transform="translate('+(w+3.6)+' '+h/2+') rotate(90)">'+h+' ft</text></g>' : "";
    return '<svg xmlns="http://www.w3.org/2000/svg" width="'+(w+10)+'" height="'+(h+12)+'" viewBox="-3 -8 '+(w+10)+' '+(h+12)+'" font-family="sans-serif"><rect x="-3" y="-8" width="'+(w+10)+'" height="'+(h+12)+'" fill="'+colors.paper+'"/><text x="0" y="-5" font-size="2" fill="'+colors.ink+'">'+escape(project.title)+'</text>'+walls+fixtures+openings+labels+dims+'</svg>';
  }

  function download(blob, name) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /* A4 landscape drawing sheet: title block, the plan, a room schedule and the design-check results.
   * Built directly as PDF (no libraries): Helvetica text, vector boxes, and the plan as a JPEG image. */
  function pdfSheet(project, bytes, imgW, imgH) {
    const PW = 842, PH = 595, M = 30;
    const plain = (t) => String(t ?? "").replace(/[×✕]/g, "x").replace(/[–—]/g, "-").replace(/[‘’′]/g, "'").replace(/[“”″]/g, '"').replace(/·/g, "-").replace(/≥/g, ">=")
      .normalize("NFKD").replace(/[^\x20-\x7e]/g, "");
    const esc = (t) => t.replace(/([\\()])/g, "\\$1");
    // Helvetica / Helvetica-Bold character widths (per 1000 em, ASCII 32–126) so right-aligned columns line up exactly
    const HW = "278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584".split(" ").map(Number), HB = "278 333 474 556 556 889 722 238 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 333 333 584 584 584 611 975 722 722 722 722 667 611 778 722 278 556 722 611 833 722 778 667 778 722 667 611 722 667 944 667 667 611 333 278 333 584 556 333 556 611 556 611 556 333 611 611 278 278 556 278 889 611 611 611 611 389 556 333 611 556 778 556 556 500 389 280 389 584".split(" ").map(Number);
    const widthOf = (t, size, bold) => [...t].reduce((sum, ch) => sum + ((bold ? HB : HW)[ch.charCodeAt(0) - 32] || 556), 0) * size / 1000;
    const ops = [];
    const rgb = (h) => [1, 3, 5].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255).toFixed(3)).join(" ");
    const rect = (x, y, w, h, fill, stroke) => { ops.push(`${fill ? rgb(fill) + " rg " : ""}${stroke ? rgb(stroke) + " RG 0.6 w " : ""}${x} ${PH - y - h} ${w} ${h} re ${fill && stroke ? "B" : fill ? "f" : "S"}`); };
    const text = (x, y, t, size = 9, bold = false, color = "#303b33", align = "left") => {
      const p = plain(t);
      const width = widthOf(p, size, bold);
      const tx = align === "right" ? x - width : align === "center" ? x - width / 2 : x;
      ops.push(`BT /${bold ? "F2" : "F1"} ${size} Tf ${rgb(color)} rg ${tx.toFixed(2)} ${(PH - y).toFixed(2)} Td (${esc(p)}) Tj ET`);
    };
    const line = (x1, y1, x2, y2, color = "#d9d6cc", w = 0.6) => ops.push(`${rgb(color)} RG ${w} w ${x1} ${PH - y1} m ${x2} ${PH - y2} l S`);
    const rules = K.validate(project);
    const req = project.requirements;
    const rooms = project.rooms.map(K.normalizeRoom);
    const areaOf = (r) => r.w * r.h * K.CELL_AREA;
    const built = rooms.filter((r) => !C.subtypeOf(r).outdoor).reduce((s, r) => s + areaOf(r), 0);
    const plotArea = req.width * req.length;
    const date = new Date().toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });

    // frame + title band
    rect(M - 10, M - 10, PW - 2 * M + 20, PH - 2 * M + 20, null, "#4b5c50");
    rect(M - 10, M - 10, PW - 2 * M + 20, 52, "#4b5c50");
    text(M + 4, M + 14, "BLUEPRINT DESIGNER - FLOOR PLAN", 7.5, true, "#dfe8dc");
    text(M + 4, M + 33, project.title || "Floor plan", 17, true, "#ffffff");
    text(PW - M - 4, M + 14, date, 8, false, "#dfe8dc", "right");
    text(PW - M - 4, M + 33, `Plot ${req.width} x ${req.length} ft  -  ${rooms.length} rooms`, 10, true, "#ffffff", "right");

    // plan image (left)
    const box = { x: M, y: M + 56, w: 540, h: PH - 2 * M - 76 };
    rect(box.x, box.y, box.w, box.h, "#fbfaf6", "#e2dfd5");
    const s = Math.min((box.w - 16) / imgW, (box.h - 16) / imgH);
    const dw = imgW * s, dh = imgH * s, dx = box.x + (box.w - dw) / 2, dy = box.y + (box.h - dh) / 2;
    ops.push(`q ${dw.toFixed(2)} 0 0 ${dh.toFixed(2)} ${dx.toFixed(2)} ${(PH - dy - dh).toFixed(2)} cm /Plan Do Q`);

    // right column
    const cx = box.x + box.w + 16, cw = PW - M - cx;
    let y = box.y + 4;
    text(cx, y + 8, "ROOM SCHEDULE", 8, true, "#4b5c50"); y += 16;
    text(cx, y + 6, "Room", 7, true, "#7a847b"); text(cx + cw - 58, y + 6, "Size (ft)", 7, true, "#7a847b", "right"); text(cx + cw, y + 6, "Area (sq ft)", 7, true, "#7a847b", "right");
    y += 10; line(cx, y, cx + cw, y);
    const maxRows = Math.min(rooms.length, 17);
    rooms.slice(0, maxRows).forEach((r, i) => {
      y += 12;
      if (i % 2 === 0) rect(cx - 2, y - 9, cw + 4, 12, "#f3f1ea");
      const name = r.name.length > 24 ? r.name.slice(0, 23) + "." : r.name;
      text(cx, y, name, 8);
      text(cx + cw - 58, y, `${r.w * K.FT} x ${r.h * K.FT}`, 8, false, "#303b33", "right");
      text(cx + cw, y, String(areaOf(r)), 8, false, "#303b33", "right");
    });
    if (rooms.length > maxRows) { y += 12; text(cx, y, `+ ${rooms.length - maxRows} more rooms`, 7.5, false, "#7a847b"); }
    y += 8; line(cx, y, cx + cw, y, "#4b5c50", 0.8);
    y += 13; text(cx, y, "Built-up area", 8, true); text(cx + cw, y, `${built.toLocaleString("en-US")} sq ft`, 8, true, "#303b33", "right");
    y += 12; text(cx, y, "Plot area", 8); text(cx + cw, y, `${plotArea.toLocaleString("en-US")} sq ft`, 8, false, "#303b33", "right");
    y += 12; text(cx, y, "Coverage", 8); text(cx + cw, y, `${plotArea ? Math.round((built / plotArea) * 100) : 0}%`, 8, false, "#303b33", "right");

    y += 24;
    const passes = rules.filter((r) => r.status === "pass").length;
    text(cx, y, "DESIGN CHECKS", 8, true, "#4b5c50"); text(cx + cw, y, `${passes}/${rules.length} pass`, 8, true, passes === rules.length ? "#3f7a43" : "#a5493a", "right");
    rules.forEach((r) => {
      y += 13;
      const ok = r.status === "pass";
      rect(cx, y - 8, 22, 10, ok ? "#e0eedd" : "#f6e1dc");
      text(cx + 11, y - 0.5, ok ? "PASS" : "FAIL", 5.5, true, ok ? "#3f7a43" : "#a5493a", "center");
      text(cx + 28, y, `${r.id}  ${r.name}`, 8);
    });

    // footer
    line(M, PH - M - 14, PW - M, PH - M - 14);
    text(M, PH - M - 3, "All dimensions in feet - 1 grid cell = 2 ft x 2 ft. Conceptual plan for early design; not for construction.", 7, false, "#7a847b");
    text(PW - M, PH - M - 3, `Generated by Blueprint Designer - ${date}`, 7, false, "#7a847b", "right");

    const content = ops.join("\n");
    const parts = ["%PDF-1.4\n"];
    const offsets = [0];
    let length = parts[0].length;
    const append = (part) => { parts.push(part); length += typeof part === "string" ? part.length : part.byteLength; };
    const object = (...segments) => { offsets.push(length); append((offsets.length - 1) + " 0 obj\n"); segments.forEach(append); append("\nendobj\n"); };
    object("<< /Type /Catalog /Pages 2 0 R >>");
    object("<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
    object(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /XObject << /Plan 4 0 R >> /Font << /F1 6 0 R /F2 7 0 R >> >> /Contents 5 0 R >>`);
    object("<< /Type /XObject /Subtype /Image /Width " + imgW + " /Height " + imgH + " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " + bytes.length + " >>\nstream\n", bytes, "\nendstream");
    object("<< /Length " + content.length + " >>\nstream\n", content, "\nendstream");
    object("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
    object("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
    const xref = length;
    append("xref\n0 8\n0000000000 65535 f \n" + offsets.slice(1).map((n) => String(n).padStart(10, "0") + " 00000 n \n").join("") + "trailer\n<< /Size 8 /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF\n");
    return new Blob(parts, { type: "application/pdf" });
  }

  async function exportPlan(project, format, options) {
    const filename = project.title.replace(/[^\p{L}\p{N} _-]/gu,"").trim() || "floor-plan";
    if (format === "JSON") {
      const {owner, ...plan} = project;
      download(new Blob([JSON.stringify(plan,null,2)], {type:"application/json"}), filename+".json");
      return;
    }
    const svg = planSVG(project, options);
    const image = new Image();
    const url = URL.createObjectURL(new Blob([svg], {type:"image/svg+xml;charset=utf-8"}));
    try {
      image.src = url;
      await image.decode();
      const canvas = document.createElement("canvas");
      const scale = 2200 / Math.max(image.naturalWidth,image.naturalHeight);
      canvas.width = Math.round(image.naturalWidth * scale);
      canvas.height = Math.round(image.naturalHeight * scale);
      canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, format === "PDF" ? "image/jpeg" : "image/png", .95));
      if (!blob) throw new Error("Could not render the plan.");
      const result = format === "PDF" ? pdfSheet(project, new Uint8Array(await blob.arrayBuffer()), canvas.width, canvas.height) : blob;
      download(result, filename+"."+format.toLowerCase());
    } finally { URL.revokeObjectURL(url); }
  }

  async function importPlan(file, sanitizeRequirements) {
    if (file.size > 5_000_000) throw new Error("Pick a JSON plan smaller than 5 MB.");
    const value = JSON.parse(await file.text());
    const validRect = (r) => r && [r.x,r.y,r.w,r.h].every((v) => Number.isFinite(v) && Math.abs(v) <= 1000) && r.w > 0 && r.h > 0;
    if (!value || typeof value.title !== "string" || !value.requirements || !Array.isArray(value.rooms) || !value.rooms.every(validRect) ||
        (value.furniture !== undefined && (!Array.isArray(value.furniture) || !value.furniture.every(validRect)))) {
      throw new Error("Choose a valid Blueprint Designer JSON plan.");
    }
    const rooms = value.rooms.map((r) => K.normalizeRoom({...r, id:K.newId("room"), name:String(r.name || "Room").slice(0,40)}));
    rooms.forEach((r) => r.openings.forEach((o) => { o.id = K.newId("op"); }));
    const furniture = (value.furniture || []).filter((f) => Object.hasOwn(C.FURNITURE_BY_ID,f.kind)).map((f) => ({
      id:K.newId("fu"), kind:f.kind, x:f.x, y:f.y, w:f.w, h:f.h, back:K.SIDES.includes(f.back) ? f.back : "top",
      angle:Number.isFinite(f.angle) ? f.angle % 360 : 0, locked:Boolean(f.locked)
    }));
    return {title:value.title.trim().slice(0,60) || "Imported plan", rooms, furniture, requirements:sanitizeRequirements(value.requirements), plot:K.plotDefaults(value.plot), version:3, template:"imported"};
  }

  window.BPPlanFiles = {fixtureCorners,doorLeaves, openingGraphics, furnitureShape, theme, exportPlan, importPlan};
})();
