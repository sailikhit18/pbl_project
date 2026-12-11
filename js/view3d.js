/* Blueprint Designer – 3D viewer (WebGL, no libraries).
 *
 *   const viewer = BP3D.create(canvas, overlayCanvas, { onModeChange })
 *   viewer.setProject(project); viewer.setMode("orbit" | "walk"); viewer.preset("top" | "front" | "side" | "iso")
 *   viewer.setOptions({ cutaway, furniture, labels }); viewer.goToRoom(id); viewer.resize(); viewer.stop()
 *
 * Orbit: drag to turn the house in any direction (yaw all the way round, pitch from just above the
 *        ground to straight down), right-drag or Shift-drag to pan, scroll or pinch to zoom.
 * Walk:  stand inside the house at eye height. W A S D / arrow keys to move, drag to look around,
 *        Shift to walk faster. Walls stop you; doors and archways let you through.
 *
 * World units are feet. World X = plan x, world Z = plan y (south), world Y = up.
 * Furniture uses the same part models as the palette icons (js/iso-icons.js).
 */
(() => {
  "use strict";
  const C = window.BPCatalog, K = window.BPCore, ISO = window.BPIso;

  const FLOOR = { bedroom: "#e4d9ec", bathroom: "#d5e7ea", kitchen: "#efe1c8", living: "#d9e6cf", dining: "#ecdcc0", work: "#d9ddef", utility: "#e5e3d8",
    circulation: "#ece7da", leisure: "#eed6d6", outdoor: "#c9ddb9", garage: "#d8d6cc" };
  const WALL = "#f6f3ec", WALL_TOP = "#5f6e62", CEIL = "#fbfaf7", GLASS = "#a9d3e6", FRAME = "#ffffff", DOOR = "#c49a6c", ENTRY = "#b4643a";
  const WALL_H = 9, CUT_H = 3.6, T = 0.4, EYE = 5.4, RADIUS = 0.9;

  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

  /* ---------- 4×4 matrices (column-major) ---------- */
  const M = {
    persp(fovy, aspect, near, far) { const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far); return [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]; },
    lookAt(e, c, up) {
      let zx = e[0] - c[0], zy = e[1] - c[1], zz = e[2] - c[2]; let l = Math.hypot(zx, zy, zz) || 1; zx /= l; zy /= l; zz /= l;
      let xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx; l = Math.hypot(xx, xy, xz) || 1; xx /= l; xy /= l; xz /= l;
      const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
      return [xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0, -(xx * e[0] + xy * e[1] + xz * e[2]), -(yx * e[0] + yy * e[1] + yz * e[2]), -(zx * e[0] + zy * e[1] + zz * e[2]), 1];
    },
    mul(a, b) { const o = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; },
    apply(m, [x, y, z]) { const w = m[3] * x + m[7] * y + m[11] * z + m[15]; return [(m[0] * x + m[4] * y + m[8] * z + m[12]) / w, (m[1] * x + m[5] * y + m[9] * z + m[13]) / w, w]; },
  };

  /* ---------- scene: a list of boxes ---------- */
  // box in PLAN terms: x, y (plan), z (height), w (x size), d (y size), h (height); optional rotation about (px, py)
  function buildScene(project, { cutaway, furniture, ceilings }) {
    const boxes = [], blockers = [];
    const req = project.requirements;
    const rooms = project.rooms.map(K.normalizeRoom);
    const add = (b) => { boxes.push(b); return b; };
    // ground and plot
    add({ x: -60, y: -60, z: -0.6, w: req.width + 120, d: req.length + 120, h: 0.3, color: "#d3e0c7" });
    add({ x: 0, y: 0, z: -0.32, w: req.width, d: req.length, h: 0.3, color: "#e6ecdc" });
    const H = cutaway ? CUT_H : WALL_H;
    rooms.forEach((room) => {
      const r = K.ftRect(room);
      const outdoor = K.isOutdoor(room);
      add({ x: r.x, y: r.y, z: -0.05, w: r.w, d: r.h, h: outdoor ? 0.12 : 0.1, material: outdoor ? 0 : ["bathroom","kitchen","utility"].includes(C.categoryOf(room)) ? 2 : 1, color: FLOOR[C.categoryOf(room)] || "#eeeeee" });
      if (outdoor) return;
      if (ceilings) add({ x: r.x, y: r.y, z: WALL_H, w: r.w, d: r.h, h: 0.25, color: CEIL, ceiling: true });
      K.SIDES.forEach((side) => {
        const e = K.edge(room, side);
        // openings on this wall line, from this room or the room on the other side
        const cuts = [];
        rooms.forEach((other) => other.openings.forEach((o) => {
          const s = K.openingSegment(other, o);
          if (s.orient === e.orient && Math.abs(s.line - e.line) < 1e-6 && s.b > e.a && s.a < e.b) cuts.push({ a: Math.max(e.a, s.a), b: Math.min(e.b, s.b), kind: o.kind });
        }));
        cuts.sort((p, q) => p.a - q.a);
        const pieces = [];
        let pos = e.a;
        cuts.forEach((c) => {
          if (c.a > pos) pieces.push({ a: pos, b: c.a, z0: 0, z1: H, solid: true });
          if (K.isWindow(c.kind)) {
            const sill = Math.min(H, c.kind === "ventilator" ? 6 : 3), top = c.kind === "ventilator" ? 7.5 : 7;
            pieces.push({ a: c.a, b: c.b, z0: 0, z1: sill, solid: true });
            if (H > sill) pieces.push({ a: c.a, b: c.b, z0: sill, z1: Math.min(H, top), glass: true });
            if (H > top) pieces.push({ a: c.a, b: c.b, z0: top, z1: H });
          } else {
            const top = c.kind === "garage-door" ? 7.5 : 7;
            if (H > top) pieces.push({ a: c.a, b: c.b, z0: top, z1: H });
            if (c.kind === "entrance") pieces.push({ a: c.a, b: c.b, z0: 0, z1: Math.min(H, top), door: true });
          }
          pos = Math.max(pos, c.b);
        });
        if (pos < e.b) pieces.push({ a: pos, b: e.b, z0: 0, z1: H, solid: true });
        // walls sit just inside the room, so two rooms that share a wall line never overlap
        const inward = side === "top" || side === "left" ? 1 : -1;
        const off = inward > 0 ? 0 : -T / 2;
        pieces.forEach((pc) => {
          if (pc.z1 <= pc.z0 || pc.b - pc.a < 0.01) return;
          const color = pc.glass ? GLASS : pc.door ? ENTRY : WALL;
          const alpha = pc.glass ? 0.35 : 1;
          const thick = pc.glass ? 0.12 : pc.door ? 0.15 : T / 2;
          const o2 = pc.glass || pc.door ? off + (T / 2 - thick) / 2 : off;
          const b = e.orient === "h"
            ? { x: pc.a, y: e.line + o2, z: pc.z0, w: pc.b - pc.a, d: thick, h: pc.z1 - pc.z0, color, alpha, wall: !pc.glass }
            : { x: e.line + o2, y: pc.a, z: pc.z0, w: thick, d: pc.b - pc.a, h: pc.z1 - pc.z0, color, alpha, wall: !pc.glass };
          if (pc.door) { // the entrance door stands open, swung into the room
            const len = pc.b - pc.a;
            Object.assign(b, e.orient === "h" ? { w: 0.15, d: len * 0.92, y: inward > 0 ? e.line : e.line - len * 0.92 } : { w: len * 0.92, d: 0.15, x: inward > 0 ? e.line : e.line - len * 0.92 });
            add(b);
            return;
          }
          add(b);
          if (pc.solid || (pc.glass === undefined && pc.z0 < 1)) blockers.push({ x0: b.x, y0: b.y, x1: b.x + b.w, y1: b.y + b.d });
          if (pc.glass) blockers.push({ x0: b.x, y0: b.y, x1: b.x + b.w, y1: b.y + b.d });
          // dark cap on cut-away walls makes the plan readable from above
          if (!pc.glass && pc.z1 === H && cutaway) add({ ...b, z: H, h: 0.06, color: WALL_TOP });
          if (pc.glass) { // window frame
            add(e.orient === "h" ? { x: pc.a, y: e.line + off, z: pc.z0 - 0.12, w: pc.b - pc.a, d: T / 2, h: 0.12, color: FRAME } : { x: e.line + off, y: pc.a, z: pc.z0 - 0.12, w: T / 2, d: pc.b - pc.a, h: 0.12, color: FRAME });
          }
        });
      });
    });
    // furniture, built from the same parts as the palette icons
    if (furniture) {
      (project.furniture || []).forEach((f) => {
        const def = C.FURNITURE_BY_ID[f.kind];
        const angle = ((f.angle || 0) * Math.PI) / 180;
        if(f.kind !== "rug") add({x:f.x+.08,y:f.y+.08,z:.09,w:Math.max(.1,f.w-.16),d:Math.max(.1,f.h-.16),h:.015,color:"#534b3f",alpha:.15,rot:angle,px:f.x+f.w/2,py:f.y+f.h/2});
        const parts = def && ISO?.parts3d ? ISO.parts3d(f) : [];
        if (!parts.length) parts.push({ x: 0, y: 0, z: 0, w: f.w, d: f.h, h: def?.h ?? 2, color: "#b6a184", alpha: 1 });
        parts.forEach((p) => add({ x: f.x + p.x, y: f.y + p.y, z: p.z, w: p.w, d: p.d, h: p.h, color: p.color, alpha: p.alpha, rot: angle, px: f.x + f.w / 2, py: f.y + f.h / 2 }));
        if (f.kind !== "rug" && (def?.h ?? 2) >= 1.2) {
          const cs = window.BPPlanFiles?.fixtureCorners ? window.BPPlanFiles.fixtureCorners(f) : [[f.x, f.y], [f.x + f.w, f.y + f.h]];
          const xs = cs.map((c) => c[0]), ys = cs.map((c) => c[1]);
          blockers.push({ x0: Math.min(...xs) + 0.2, y0: Math.min(...ys) + 0.2, x1: Math.max(...xs) - 0.2, y1: Math.max(...ys) - 0.2 });
        }
      });
    }
    return { boxes, blockers, rooms };
  }

  // Turn boxes into triangle arrays: position (3), normal (3), colour (4)
  function mesh(boxes) {
    const opaque = [], clear = [];
    boxes.forEach((b) => {
      const out = (b.alpha ?? 1) < 1 ? clear : opaque;
      const [r, g, bl] = rgb(b.color);
      const a = b.alpha ?? 1;
      const cos = Math.cos(b.rot || 0), sin = Math.sin(b.rot || 0);
      const P = (x, y, z) => { // plan (x, y, z-up) -> world (x, y-up, z)
        if (b.rot) { const dx = x - b.px, dy = y - b.py; x = b.px + dx * cos - dy * sin; y = b.py + dx * sin + dy * cos; }
        return [x, z, y];
      };
      const x0 = b.x, x1 = b.x + b.w, y0 = b.y, y1 = b.y + b.d, z0 = b.z, z1 = b.z + b.h;
      const c = [P(x0, y0, z0), P(x1, y0, z0), P(x1, y1, z0), P(x0, y1, z0), P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)];
      const face = (i0, i1, i2, i3) => {
        const A = c[i0], B = c[i1], Cc = c[i2];
        const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], v = [Cc[0] - A[0], Cc[1] - A[1], Cc[2] - A[2]];
        let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        const l = Math.hypot(...n) || 1; n = n.map((q) => q / l);
        [i0, i1, i2, i0, i2, i3].forEach((i) => out.push(...c[i], ...n, r, g, bl, a, b.material || 0));
      };
      face(4, 7, 6, 5); // top
      face(0, 1, 2, 3); // bottom
      face(0, 4, 5, 1); // north (plan y0)
      face(3, 2, 6, 7); // south
      face(0, 3, 7, 4); // west
      face(1, 5, 6, 2); // east
    });
    return { opaque: new Float32Array(opaque), clear: new Float32Array(clear) };
  }

  const VS = `attribute vec3 aPos; attribute vec3 aNor; attribute vec4 aCol; attribute float aMaterial; varying float vMaterial; uniform mat4 uMVP; varying vec3 vNor; varying vec4 vCol; varying vec3 vPos;
    void main(){ gl_Position = uMVP * vec4(aPos, 1.0); vMaterial = aMaterial; vNor = aNor; vCol = aCol; vPos = aPos; }`;
  const FS = `precision mediump float; varying float vMaterial; varying vec3 vNor; varying vec4 vCol; varying vec3 vPos; uniform vec3 uLight; uniform vec3 uEye; uniform float uFog; uniform float uInside;
    void main(){
      vec3 n = normalize(vNor);
      float diff = max(dot(n, normalize(uLight)), 0.0);
      float hemi = 0.5 + 0.5 * n.y;
      float outside = 0.38 + 0.22 * hemi + 0.52 * diff;
      float inside = 0.80 + 0.14 * abs(dot(n, normalize(uLight))) + 0.08 * hemi; // soft, even indoor light
      vec3 col = vCol.rgb * mix(outside, inside, uInside);
      float spec = pow(max(dot(reflect(-normalize(uLight), n), normalize(uEye - vPos)), 0.0), 24.0) * 0.08;
      col += spec;
      if (vMaterial > 0.5 && n.y > 0.9) {
        bool tiled = vMaterial > 1.5;
        vec2 cell = tiled ? vPos.xz / 2.0 : vec2(vPos.x / 5.0 + mod(floor(vPos.z),2.0)*0.5, vPos.z);
        vec2 uv = fract(cell);
        float edge = min(min(uv.x,1.0-uv.x),min(uv.y,1.0-uv.y));
        float fade = 1.0-smoothstep(35.0,100.0,length(uEye-vPos));
        float seam = (1.0-smoothstep(0.005,0.036,edge))*fade;
        col *= 1.0 - seam * 0.18;
        if (!tiled) col *= 1.0 + 0.022*sin(floor(cell.x)*2.7+floor(cell.y)*1.9);
      }
      float d = length(uEye - vPos);
      col = mix(col, vec3(0.93, 0.95, 0.96), clamp((d - uFog) / (uFog * 2.5), 0.0, 0.55) * (1.0 - uInside));
      col *= mix(vec3(0.95,0.98,1.02),vec3(1.04,1.015,0.96),diff);
      gl_FragColor = vec4(col, vCol.a);
    }`;

  function create(canvas, overlay, { onModeChange } = {}) {
    const gl = canvas.getContext("webgl", { antialias: true, alpha: true, premultipliedAlpha: false });
    if (!gl) return null;
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    const loc = { material: gl.getAttribLocation(prog,"aMaterial"), pos: gl.getAttribLocation(prog, "aPos"), nor: gl.getAttribLocation(prog, "aNor"), col: gl.getAttribLocation(prog, "aCol"),
      mvp: gl.getUniformLocation(prog, "uMVP"), inside: gl.getUniformLocation(prog, "uInside"), light: gl.getUniformLocation(prog, "uLight"), eye: gl.getUniformLocation(prog, "uEye"), fog: gl.getUniformLocation(prog, "uFog") };
    const bufOpaque = gl.createBuffer(), bufClear = gl.createBuffer();
    let counts = { opaque: 0, clear: 0 };
    let project = null, scene = null;
    const opts = { cutaway: true, furniture: true, labels: true };
    let mode = "orbit";
    const orbit = { yaw: 35, pitch: 42, dist: 80, target: [20, 0, 30] };
    const walker = { x: 0, y: 0, yaw: 0, pitch: -4 };
    const keys = new Set();
    let raf = 0, last = 0, running = false;
    const octx = overlay ? overlay.getContext("2d") : null;
    let lastMVP = null;

    function rebuild() {
      if (!project) return;
      scene = buildScene(project, { cutaway: mode === "orbit" && opts.cutaway, furniture: opts.furniture, ceilings: mode === "walk" });
      const m = mesh(scene.boxes);
      gl.bindBuffer(gl.ARRAY_BUFFER, bufOpaque); gl.bufferData(gl.ARRAY_BUFFER, m.opaque, gl.STATIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, bufClear); gl.bufferData(gl.ARRAY_BUFFER, m.clear, gl.STATIC_DRAW);
      counts = { opaque: m.opaque.length / 11, clear: m.clear.length / 11 };
    }
    function size() {
      const dpr = Math.min(3, Math.max(1.25, window.devicePixelRatio || 1), 4096 / Math.max(1, canvas.clientWidth, canvas.clientHeight));
      const w = Math.max(1, Math.round(canvas.clientWidth * dpr)), h = Math.max(1, Math.round(canvas.clientHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      if (overlay && (overlay.width !== w || overlay.height !== h)) { overlay.width = w; overlay.height = h; }
      return { w, h, dpr };
    }
    function camera() {
      if (mode === "walk") {
        const yaw = (walker.yaw * Math.PI) / 180, pitch = (walker.pitch * Math.PI) / 180;
        const eye = [walker.x, EYE, walker.y];
        const dir = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
        return { eye, center: [eye[0] + dir[0], eye[1] + dir[1], eye[2] + dir[2]], fov: 74, near: 0.3, far: 600, fog: 60 };
      }
      const yaw = (orbit.yaw * Math.PI) / 180, pitch = (orbit.pitch * Math.PI) / 180;
      const t = orbit.target;
      const eye = [t[0] + orbit.dist * Math.cos(pitch) * Math.sin(yaw), t[1] + orbit.dist * Math.sin(pitch), t[2] + orbit.dist * Math.cos(pitch) * Math.cos(yaw)];
      return { eye, center: t, fov: 45, near: 1, far: 2000, fog: orbit.dist * 2.2 };
    }
    function draw() {
      if (!scene) return;
      const { w, h, dpr } = size();
      gl.viewport(0, 0, w, h);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.CULL_FACE);
      gl.useProgram(prog);
      const cam = camera();
      const up = mode === "orbit" && orbit.pitch > 89.5 ? [Math.sin((orbit.yaw * Math.PI) / 180) * -1, 0, -Math.cos((orbit.yaw * Math.PI) / 180)] : [0, 1, 0];
      const mvp = M.mul(M.persp((cam.fov * Math.PI) / 180, w / h, cam.near, cam.far), M.lookAt(cam.eye, cam.center, up));
      lastMVP = mvp;
      gl.uniformMatrix4fv(loc.mvp, false, new Float32Array(mvp));
      gl.uniform3f(loc.light, 0.45, 0.85, 0.35);
      gl.uniform3f(loc.eye, ...cam.eye);
      gl.uniform1f(loc.fog, cam.fog);
      gl.uniform1f(loc.inside, mode === "walk" ? 1 : 0);
      const bind = (buf) => {
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.enableVertexAttribArray(loc.pos); gl.vertexAttribPointer(loc.pos, 3, gl.FLOAT, false, 44, 0);
        gl.enableVertexAttribArray(loc.nor); gl.vertexAttribPointer(loc.nor, 3, gl.FLOAT, false, 44, 12);
        gl.enableVertexAttribArray(loc.col); gl.vertexAttribPointer(loc.col, 4, gl.FLOAT, false, 44, 24);
        gl.enableVertexAttribArray(loc.material); gl.vertexAttribPointer(loc.material, 1, gl.FLOAT, false, 44, 40);
      };
      gl.disable(gl.BLEND); gl.depthMask(true);
      if (counts.opaque) { bind(bufOpaque); gl.drawArrays(gl.TRIANGLES, 0, counts.opaque); }
      if (counts.clear) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.disable(gl.CULL_FACE); bind(bufClear); gl.drawArrays(gl.TRIANGLES, 0, counts.clear); gl.depthMask(true); }
      drawOverlay(w, h, dpr, mvp);
    }
    // room labels (orbit) or minimap + crosshair (walk)
    function drawOverlay(w, h, dpr, mvp) {
      if (!octx) return;
      octx.setTransform(1, 0, 0, 1, 0, 0);
      octx.clearRect(0, 0, w, h);
      octx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const W = w / dpr, Hh = h / dpr;
      if (mode === "orbit" && opts.labels) {
        octx.font = "600 12px 'DM Sans', system-ui, sans-serif";
        octx.textAlign = "center";
        scene.rooms.forEach((room) => {
          const r = K.ftRect(room);
          const [x, y, wz] = M.apply(mvp, [r.x + r.w / 2, (mode === "orbit" && opts.cutaway ? CUT_H : WALL_H) + 0.6, r.y + r.h / 2]);
          if (wz <= 0) return;
          const sx = (x * 0.5 + 0.5) * W, sy = (1 - (y * 0.5 + 0.5)) * Hh;
          const tw = octx.measureText(room.name).width + 14;
          octx.fillStyle = "rgba(255,254,250,.9)";
          octx.beginPath(); octx.roundRect ? octx.roundRect(sx - tw / 2, sy - 10, tw, 20, 10) : octx.rect(sx - tw / 2, sy - 10, tw, 20); octx.fill();
          octx.strokeStyle = "rgba(75,92,80,.25)"; octx.stroke();
          octx.fillStyle = "#33413a"; octx.fillText(room.name, sx, sy + 4);
        });
      }
      if (mode === "walk") {
        // crosshair
        octx.strokeStyle = "rgba(255,255,255,.85)"; octx.lineWidth = 2;
        octx.beginPath(); octx.moveTo(W / 2 - 7, Hh / 2); octx.lineTo(W / 2 + 7, Hh / 2); octx.moveTo(W / 2, Hh / 2 - 7); octx.lineTo(W / 2, Hh / 2 + 7); octx.stroke();
        // minimap
        const req = project.requirements;
        const mm = 150, s = mm / Math.max(req.width, req.length), ox = W - mm - 14, oy = 14;
        octx.fillStyle = "rgba(255,254,250,.92)"; octx.strokeStyle = "rgba(75,92,80,.35)";
        octx.beginPath(); octx.rect(ox - 6, oy - 6, req.width * s + 12, req.length * s + 12); octx.fill(); octx.stroke();
        scene.rooms.forEach((room) => {
          const r = K.ftRect(room);
          octx.fillStyle = FLOOR[C.categoryOf(room)] || "#eee"; octx.fillRect(ox + r.x * s, oy + r.y * s, r.w * s, r.h * s);
          octx.strokeStyle = "#6b7a6d"; octx.lineWidth = 1; octx.strokeRect(ox + r.x * s, oy + r.y * s, r.w * s, r.h * s);
        });
        const px = ox + walker.x * s, py = oy + walker.y * s, a = (walker.yaw * Math.PI) / 180;
        octx.fillStyle = "#c0703c";
        octx.beginPath(); octx.moveTo(px + Math.sin(a) * 8, py - Math.cos(a) * 8); octx.lineTo(px + Math.sin(a + 2.4) * 6, py - Math.cos(a + 2.4) * 6); octx.lineTo(px + Math.sin(a - 2.4) * 6, py - Math.cos(a - 2.4) * 6); octx.closePath(); octx.fill();
        const here = scene.rooms.find((room) => { const r = K.ftRect(room); return walker.x >= r.x && walker.x <= r.x + r.w && walker.y >= r.y && walker.y <= r.y + r.h; });
        octx.font = "700 13px 'DM Sans', system-ui, sans-serif"; octx.textAlign = "left";
        const label = here ? here.name : "Outside";
        const tw = octx.measureText(label).width + 22;
        octx.fillStyle = "rgba(43,52,45,.82)"; octx.beginPath(); octx.roundRect ? octx.roundRect(14, 14, tw, 28, 14) : octx.rect(14, 14, tw, 28); octx.fill();
        octx.fillStyle = "#fff"; octx.fillText(label, 25, 33);
      }
    }
    const render = () => { if (!running) requestAnimationFrame(draw); };

    /* ---------- walking ---------- */
    function free(x, y) {
      const req = project.requirements;
      if (x < -20 || y < -20 || x > req.width + 20 || y > req.length + 20) return false;
      return !scene.blockers.some((b) => x > b.x0 - RADIUS && x < b.x1 + RADIUS && y > b.y0 - RADIUS && y < b.y1 + RADIUS);
    }
    function step(t) {
      const dt = Math.min(0.05, (t - last) / 1000 || 0);
      last = t;
      let fwd = 0, side = 0, turn = 0;
      if (keys.has("w") || keys.has("arrowup")) fwd += 1;
      if (keys.has("s") || keys.has("arrowdown")) fwd -= 1;
      if (keys.has("a")) side -= 1;
      if (keys.has("d")) side += 1;
      if (keys.has("arrowleft") || keys.has("q")) turn -= 1;
      if (keys.has("arrowright") || keys.has("e")) turn += 1;
      walker.yaw += turn * 90 * dt;
      const speed = (keys.has("shift") ? 14 : 7) * dt;
      const a = (walker.yaw * Math.PI) / 180;
      const dx = (Math.sin(a) * fwd + Math.cos(a) * side) * speed, dy = (-Math.cos(a) * fwd + Math.sin(a) * side) * speed;
      if (dx || dy) { // slide along walls: try each axis on its own
        if (free(walker.x + dx, walker.y)) walker.x += dx;
        if (free(walker.x, walker.y + dy)) walker.y += dy;
      }
      draw();
      if (keys.size && mode === "walk") raf = requestAnimationFrame(step); else { running = false; }
    }
    function startLoop() { if (running) return; running = true; last = performance.now(); raf = requestAnimationFrame(step); }
    function placeWalker(room, facingIn = true) {
      const rooms = scene.rooms;
      const entry = K.mainEntrances(rooms)[0];
      if (!room && entry) {
        const s = K.openingSegment(entry.room, entry.o), mid = (s.a + s.b) / 2;
        const into = { top: [0, 1], bottom: [0, -1], left: [1, 0], right: [-1, 0] }[entry.o.side];
        const [x, y] = s.orient === "h" ? [mid, s.line] : [s.line, mid];
        walker.x = x + into[0] * 3; walker.y = y + into[1] * 3;
        walker.yaw = Math.atan2(into[0], -into[1]) * 180 / Math.PI;
        walker.pitch = -4;
        if (free(walker.x, walker.y)) return;
      }
      const target = room || rooms.find((r) => !K.isOutdoor(r)) || rooms[0];
      if (!target) { walker.x = project.requirements.width / 2; walker.y = project.requirements.length / 2; return; }
      const r = K.ftRect(target);
      // stand just inside the room's doorway, looking in – the way you'd walk in
      const link = K.passageLinks(rooms).find((l) => (l.a.id === target.id || l.b?.id === target.id) && l.o.kind !== "window");
      if (link) {
        const owner = link.a, s = K.openingSegment(owner, link.o), mid = (s.a + s.b) / 2;
        const [dx0, dy0] = s.orient === "h" ? [mid, s.line] : [s.line, mid];
        const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
        for (const back of [0.9, 2.2, 1.6, 3]) {
          const into = s.orient === "h" ? [0, Math.sign(cy - dy0) || 1] : [Math.sign(cx - dx0) || 1, 0];
          const x = dx0 + into[0] * back, y = dy0 + into[1] * back;
          if (free(x, y)) {
            walker.x = x; walker.y = y;
            walker.yaw = Math.atan2(cx - x, -(cy - y)) * 180 / Math.PI; // face the room's centre
            walker.pitch = -6;
            return;
          }
        }
      }
      // the free spot closest to the room's centre
      let best = null;
      for (let y = r.y + 1; y <= r.y + r.h - 1; y += 0.5) for (let x = r.x + 1; x <= r.x + r.w - 1; x += 0.5) {
        if (!free(x, y)) continue;
        const d = Math.hypot(x - r.x - r.w / 2, y - r.y - r.h / 2);
        if (!best || d < best.d) best = { x, y, d };
      }
      walker.x = best ? best.x : r.x + r.w / 2; walker.y = best ? best.y : r.y + r.h / 2;
      walker.yaw = r.w >= r.h ? 90 : 0;
      if (facingIn) walker.pitch = -4;
    }

    /* ---------- input ---------- */
    let drag = null;
    const pinch = new Map();
    canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    canvas.addEventListener("pointerdown", (e) => {
      canvas.setPointerCapture(e.pointerId);
      canvas.focus({ preventScroll: true });
      pinch.set(e.pointerId, { x: e.clientX, y: e.clientY });
      drag = { x: e.clientX, y: e.clientY, pan: e.button === 2 || e.shiftKey, yaw: mode === "walk" ? walker.yaw : orbit.yaw, pitch: mode === "walk" ? walker.pitch : orbit.pitch, target: [...orbit.target] };
    });
    canvas.addEventListener("pointermove", (e) => {
      if (!drag) return;
      if (pinch.has(e.pointerId)) pinch.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch.size === 2 && mode === "orbit") {
        const [p, q] = [...pinch.values()];
        const d = Math.hypot(p.x - q.x, p.y - q.y);
        if (drag.pinch) orbit.dist = Math.max(10, Math.min(600, orbit.dist * (drag.pinch / d)));
        drag.pinch = d; render(); return;
      }
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (mode === "walk") {
        walker.yaw = drag.yaw + dx * 0.25;
        walker.pitch = Math.max(-80, Math.min(80, drag.pitch - dy * 0.2));
      } else if (drag.pan) {
        const a = (orbit.yaw * Math.PI) / 180, k = orbit.dist / 700;
        // camera right = (cos a, -sin a), ground-forward = (-sin a, -cos a) in world x/z
        orbit.target = [drag.target[0] - Math.cos(a) * dx * k - Math.sin(a) * dy * k, 0, drag.target[2] + Math.sin(a) * dx * k - Math.cos(a) * dy * k];
      } else {
        orbit.yaw = drag.yaw - dx * 0.35;
        orbit.pitch = Math.max(3, Math.min(90, drag.pitch + dy * 0.3));
      }
      render();
    });
    const endDrag = (e) => { pinch.delete(e.pointerId); if (!pinch.size) drag = null; };
    canvas.addEventListener("pointerup", endDrag);
    canvas.addEventListener("pointercancel", endDrag);
    canvas.addEventListener("wheel", (e) => {
      e.preventDefault();
      if (mode === "walk") { const a = (walker.yaw * Math.PI) / 180, s = e.deltaY < 0 ? 1.5 : -1.5; if (free(walker.x + Math.sin(a) * s, walker.y - Math.cos(a) * s)) { walker.x += Math.sin(a) * s; walker.y -= Math.cos(a) * s; } }
      else orbit.dist = Math.max(10, Math.min(600, orbit.dist * (e.deltaY < 0 ? 0.9 : 1.1)));
      render();
    }, { passive: false });
    const MOVE_KEYS = new Set(["w", "a", "s", "d", "q", "e", "arrowup", "arrowdown", "arrowleft", "arrowright", "shift"]);
    canvas.addEventListener("keydown", (e) => {
      const k = e.key.toLowerCase();
      if (mode !== "walk" || !MOVE_KEYS.has(k)) return;
      e.preventDefault();
      keys.add(k); startLoop();
    });
    canvas.addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));
    canvas.addEventListener("blur", () => keys.clear());

    /* ---------- public API ---------- */
    const api = {
      isWebGL: true,
      setProject(p) {
        project = p;
        const req = p.requirements;
        orbit.target = [req.width / 2, 0, req.length / 2];
        orbit.dist = Math.max(req.width, req.length) * 1.55;
        rebuild();
        if (mode === "walk") placeWalker(null);
        render();
      },
      setOptions(o) { Object.assign(opts, o); rebuild(); render(); },
      setMode(m) {
        if (m === mode) return;
        mode = m;
        keys.clear();
        rebuild();
        if (mode === "walk") placeWalker(null);
        onModeChange?.(mode);
        render();
        canvas.focus({ preventScroll: true });
      },
      get mode() { return mode; },
      preset(name) {
        if (mode !== "orbit") api.setMode("orbit");
        const v = { top: [0, 90], front: [0, 18], side: [90, 18], back: [180, 18], iso: [35, 42] }[name] || [35, 42];
        orbit.yaw = v[0]; orbit.pitch = v[1];
        const req = project.requirements;
        orbit.target = [req.width / 2, 0, req.length / 2];
        orbit.dist = Math.max(req.width, req.length) * (name === "top" ? 1.35 : 1.55);
        render();
      },
      goToRoom(id) {
        const room = scene?.rooms.find((r) => r.id === id);
        if (!room) return;
        if (mode !== "walk") { mode = "walk"; rebuild(); onModeChange?.(mode); }
        placeWalker(room);
        render();
        canvas.focus({ preventScroll: true });
      },
      // on-screen buttons (touch): hold a direction
      hold(key, on) { if (on) { keys.add(key); startLoop(); } else keys.delete(key); },
      look(deg) { walker.yaw += deg; render(); },
      resize: render,
      stop() { keys.clear(); cancelAnimationFrame(raf); running = false; },
      debug: () => ({ walker: { ...walker }, orbit: { ...orbit }, boxes: scene?.boxes.length, blockers: scene?.blockers.length, mvp: lastMVP }),
    };
    return api;
  }

  window.BP3D = { create, buildScene };
})();
