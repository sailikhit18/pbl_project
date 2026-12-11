/* Blueprint Designer – app shell: accounts, guest mode, dashboard, requirements, templates.
 * Projects are always kept in this browser's localStorage. When Supabase is configured (js/backend.js),
 * accounts are real Supabase accounts and projects sync to the cloud. Without it, accounts are a local
 * demo only (no server, not real security).
 */
(() => {
  "use strict";
  if ("serviceWorker" in navigator && /^(https?:)$/.test(location.protocol)) navigator.serviceWorker.register("sw.js").catch(() => {});

  /* ---------- storage ---------- */
  const STORAGE = {
    user: "blueprint-user",
    session: "blueprint-session",
    requirements: "blueprint-requirements",
    projects: "blueprint-projects",
    current: "blueprint-current-project",
  };
  const LEGACY_PROJECT = "blueprint-project"; // single-project key used by the old version

  const read = (key, fallback) => {
    try {
      const value = JSON.parse(localStorage.getItem(key));
      return value ?? fallback;
    } catch {
      return fallback;
    }
  };
  const write = (key, value) => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch {
      toast("Couldn’t save – your browser storage may be full or blocked.");
      return false;
    }
  };
  const remove = (key) => {
    try { localStorage.removeItem(key); } catch { /* ignore */ }
  };

  /* ---------- helpers ---------- */
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`);
  const escapeHTML = (text) => String(text ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  const pad2 = (n) => String(n).padStart(2, "0");

  function toast(message) {
    const el = $(".toast");
    if (!el) return;
    el.textContent = message;
    el.classList.add("visible");
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => el.classList.remove("visible"), 3200);
  }

  // Demo-only password hashing so the raw password is never kept in storage.
  async function hashPassword(password, email) {
    const text = `${email}:${password}:blueprint-demo`;
    if (window.crypto?.subtle && window.isSecureContext) {
      const buffer = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
      return Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, "0")).join("");
    }
    let h = 5381; // fallback for non-secure contexts
    for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) >>> 0;
    return `djb2-${h.toString(16)}`;
  }

  function relativeDay(iso) {
    if (!iso) return "Not edited yet";
    const then = new Date(iso);
    const startOf = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const days = Math.round((startOf(new Date()) - startOf(then)) / 864e5);
    if (days <= 0) return "Edited today";
    if (days === 1) return "Edited yesterday";
    if (days < 7) return `Edited ${days} days ago`;
    return `Edited ${then.toLocaleDateString(undefined, { day: "numeric", month: "short" })}`;
  }

  /* ---------- room colour groups (dashboard previews) ---------- */
  function typeKey(value) {
    const v = String(value || "").toLowerCase();
    if (v.startsWith("living")) return "living";
    if (v === "balcony") return "outdoor";
    if (v === "parking") return "garage";
    return ["kitchen", "bedroom", "bathroom", "dining", "work", "utility", "circulation", "leisure", "outdoor", "garage"].find((t) => v.startsWith(t)) || "bedroom";
  }

  const FEET_PER_CELL = 2;
  const overlaps = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

  // Fill gaps in saved requirements (older versions saved length as null)
  function sanitizeReq(r) {
    const d = { width: 40, length: 60, bedrooms: 2, bathrooms: 2, parking: false, balcony: true };
    const o = { ...d, ...(r || {}) };
    ["width", "length"].forEach((k) => { const n = Number(o[k]); o[k] = Number.isFinite(n) && n >= 15 && n <= 200 ? n : d[k]; });
    ["bedrooms", "bathrooms"].forEach((k) => { o[k] = clamp(Number(o[k]) || d[k], 1, 3); });
    return o;
  }

  /* ---------- projects ---------- */
  // All projects in this browser, for every owner (an account email, or "guest")
  function loadAllProjects() {
    let projects = read(STORAGE.projects, []);
    if (!Array.isArray(projects)) projects = [];
    let changed = false;
    projects.forEach((p) => {
      if (!p.id) { p.id = uid(); changed = true; } // migrate old data
      if (!p.owner) { p.owner = currentOwner(); changed = true; }
    });
    const legacy = read(LEGACY_PROJECT, null);
    if (legacy?.rooms && !projects.some((p) => p.title === legacy.title)) {
      projects.unshift({ ...legacy, id: uid(), owner: currentOwner() });
      changed = true;
    }
    if (legacy) remove(LEGACY_PROJECT);
    if (changed) write(STORAGE.projects, projects);
    return projects;
  }
  // Projects of whoever is using the site right now
  const loadProjects = () => loadAllProjects().filter((p) => p.owner === currentOwner());
  const saveProjects = (mine) => {
    const owner = currentOwner();
    const all = loadAllProjects();
    const previousIds = all.filter((p) => p.owner === owner).map((p) => p.id);
    const others = all.filter((p) => p.owner !== owner);
    const ok = write(STORAGE.projects, [...mine.map((p) => ({ ...p, owner })), ...others]);
    if (ok && loggedIn) window.BPBackend?.onLocalSave?.(mine, previousIds); // cloud sync, if configured
    return ok;
  };
  // Move a guest's designs into an account after sign-up or log-in
  function claimGuestProjects(email) {
    const all = loadAllProjects();
    const guestOnes = all.filter((p) => p.owner === GUEST);
    if (!guestOnes.length) return 0;
    const taken = all.filter((p) => p.owner === email);
    guestOnes.forEach((p) => { p.title = uniqueTitle(p.title, taken); p.owner = email; taken.push(p); });
    write(STORAGE.projects, all);
    return guestOnes.length;
  }
  function uniqueTitle(base, projects) {
    if (!projects.some((p) => p.title === base)) return base;
    let n = 2;
    while (projects.some((p) => p.title === `${base} ${n}`)) n++;
    return `${base} ${n}`;
  }

  /* ---------- session & guards ---------- */
  const page = document.body.classList.contains("editor-page") ? "editor"
    : document.body.classList.contains("app-page") ? "app"
    : document.body.classList.contains("auth-page") ? "auth" : "public";
  const user = read(STORAGE.user, null);
  const session = read(STORAGE.session, null);
  const loggedIn = Boolean(user && session && session.email === user.email);
  const GUEST = "guest";
  function currentOwner() { return loggedIn ? user.email : GUEST; }
  const thisPage = location.pathname.split("/").pop() || "index.html";

  if (!loggedIn && (page === "app" || page === "editor")) {
    $$(".app-user").forEach((box) => {
      box.innerHTML = '<span class="user-name">Local workspace</span><a class="btn btn-quiet btn-sm" href="login.html">Log in</a>';
    });
  }

  // Header: show the right buttons on the public page
  if (page === "public" && loggedIn) {
    $$("[data-guest-only]").forEach((el) => { el.hidden = true; });
    $$("[data-member-only]").forEach((el) => { el.hidden = false; });
  }

  if (loggedIn) {
    const name = user.name || user.email || "Your account";
    $$("[data-user-name]").forEach((el) => { el.textContent = name.split(" ")[0]; });
    $$(".user-name").forEach((el) => { el.textContent = name; });
    $$(".user-avatar").forEach((el) => { el.textContent = name.trim().charAt(0).toUpperCase() || "·"; });
  }

  $$("[data-logout]").forEach((link) => link.addEventListener("click", async (event) => {
    event.preventDefault();
    if (session?.cloud && window.BPBackend) { await window.BPBackend.ready; await window.BPBackend.signOut(); }
    remove(STORAGE.session);
    location.href = "index.html";
  }));

  $$("[data-year]").forEach((el) => { el.textContent = new Date().getFullYear(); });

  /* ---------- shared UI ---------- */
  $$(".menu-toggle").forEach((button) => {
    const nav = button.parentElement.querySelector(".main-nav, .app-nav");
    if (!nav) return;
    button.addEventListener("click", () => {
      const open = nav.classList.toggle("open");
      button.setAttribute("aria-expanded", String(open));
    });
    nav.addEventListener("click", (event) => {
      if (event.target.closest("a")) { nav.classList.remove("open"); button.setAttribute("aria-expanded", "false"); }
    });
  });

  $$(".password-toggle").forEach((button) => {
    button.addEventListener("click", () => {
      const input = button.parentElement.querySelector("input");
      const showing = input.type === "text";
      input.type = showing ? "password" : "text";
      button.textContent = showing ? "Show" : "Hide";
      button.setAttribute("aria-label", showing ? "Show password" : "Hide password");
    });
  });

  $$("[data-demo-message]").forEach((link) => {
    link.addEventListener("click", (event) => {
      event.preventDefault();
      toast(link.dataset.demoMessage);
    });
  });

  /* ---------- sign up & log in ---------- */
  const nextPage = () => {
    const next = new URLSearchParams(location.search).get("next") || "";
    return /^[a-z-]+\.html$/.test(next) ? next : "dashboard.html"; // only allow our own pages
  };

  $$('[data-form="signup"], [data-form="login"]').forEach((form) => {
    const message = $(".form-message", form);
    const submit = $('button[type="submit"]', form);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      message.textContent = "";
      if (!form.reportValidity()) return;
      const data = new FormData(form);
      const email = String(data.get("email")).trim().toLowerCase();
      const password = String(data.get("password"));
      submit.disabled = true;
      try {
        if (form.dataset.form === "signup" && password !== data.get("confirmPassword")) {
          message.textContent = "Those passwords don’t match yet. Please check and try again.";
          $('[name="confirmPassword"]', form).focus();
          return;
        }
        const cloud = window.BPBackend ? await window.BPBackend.ready : false;
        if (cloud) { await cloudAuth(form, data, email, password, message); return; }
        if (form.dataset.form === "signup") {
          const name = String(data.get("name")).trim();
          if (password !== data.get("confirmPassword")) {
            message.textContent = "Those passwords don’t match yet. Please check and try again.";
            $('[name="confirmPassword"]', form).focus();
            return;
          }
          const existing = read(STORAGE.user, null);
          if (existing && existing.email === email) {
            message.innerHTML = 'An account with this email already exists. <a href="login.html">Log in instead</a>.';
            return;
          }
          write(STORAGE.user, { name, email, passwordHash: await hashPassword(password, email), created: new Date().toISOString() });
          write(STORAGE.session, { email, since: new Date().toISOString() });
          const moved = claimGuestProjects(email);
          toast(moved ? "Account ready – your guest design is now saved to it." : "Your account is ready. Welcome to Blueprint Designer!");
          setTimeout(() => { location.href = nextPage(); }, 600);
          return;
        }

        const saved = read(STORAGE.user, null);
        if (!saved || saved.email !== email) {
          message.innerHTML = 'No account was found for this email in this browser. <a href="signup.html">Create one</a> – it takes a moment.';
          return;
        }
        const hash = await hashPassword(password, email);
        const matches = saved.passwordHash ? saved.passwordHash === hash : saved.password === password; // old accounts stored the raw password
        if (!matches) {
          message.textContent = "That password doesn’t match this account.";
          return;
        }
        if (!saved.passwordHash) write(STORAGE.user, { name: saved.name, email, passwordHash: hash, created: saved.created });
        write(STORAGE.session, { email, since: new Date().toISOString(), remember: data.get("remember") === "on" });
        claimGuestProjects(email);
        location.href = nextPage();
      } finally {
        submit.disabled = false;
      }
    });
  });

  /* ---------- real accounts (Supabase) ---------- */
  const B = () => window.BPBackend;
  function friendlyAuthError(err) {
    const m = String(err?.message || err);
    if (/invalid login credentials/i.test(m)) return "That email and password don’t match an account.";
    if (/email not confirmed/i.test(m)) return "Your account was created, but sign-in is blocked by the server’s email-confirmation setting. Ask the site owner to turn off “Confirm email” in Supabase.";
    if (/already registered|already exists/i.test(m)) return "An account with this email already exists. Log in instead.";
    if (/rate limit|too many/i.test(m)) return "Too many attempts. Please wait a minute and try again.";
    if (/password should be|weak password/i.test(m)) return "Please choose a longer password (at least 6 characters).";
    if (/failed to fetch|network/i.test(m)) return "Couldn’t reach the server. Check your connection and try again.";
    return m;
  }
  async function finishCloudLogin(user, remember = true) {
    B().rememberUser(user, remember);
    const moved = claimGuestProjects(user.email);
    await B().syncAll();
    return moved;
  }
  async function cloudAuth(form, data, email, password, message) {
    try {
      if (form.dataset.form === "signup") {
        const name = String(data.get("name")).trim();
        const res = await B().signUp({ name, email, password });
        // No email-verification step: sign the new user straight in.
        // (Turn off "Confirm email" in Supabase → Authentication → Sign In / Providers → Email.)
        const user = res.needsConfirmation ? await B().signIn({ email, password }) : res.user;
        const moved = await finishCloudLogin(user);
        toast(moved ? "Account ready – your guest design is now saved to it." : "Your account is ready. Welcome to Blueprint Designer!");
        setTimeout(() => { location.href = nextPage(); }, 600);
        return;
      }
      const user = await B().signIn({ email, password });
      await finishCloudLogin(user, data.get("remember") === "on");
      location.href = nextPage();
    } catch (err) {
      message.textContent = friendlyAuthError(err);
    }
  }
  // Login page: forgotten password, return from the confirmation e-mail, and setting a new password
  const loginForm = $('[data-form="login"]');
  if (loginForm) {
    const msg = $(".form-message", loginForm);
    $("[data-forgot]")?.addEventListener("click", async (event) => {
      event.preventDefault();
      const cloud = window.BPBackend ? await B().ready : false;
      if (!cloud) { toast("Password reset needs the cloud backend (Supabase). In local demo mode, create a new account instead."); return; }
      const email = String(loginForm.elements.namedItem("email").value).trim().toLowerCase();
      if (!/^\S+@\S+\.\S+$/.test(email)) { msg.textContent = "Type your email address above first, then click “Forgot password?” again."; loginForm.elements.namedItem("email").focus(); return; }
      try { await B().resetPassword(email); msg.textContent = `If there’s an account for ${email}, a reset link is on its way. Check your inbox.`; }
      catch (err) { msg.textContent = friendlyAuthError(err); }
    });
    const params = new URLSearchParams(location.search);
    window.BPBackend?.ready.then(async (cloud) => {
      if (!cloud) return;
      const showReset = () => {
        if ($(".reset-dialog")) return;
        const dialog = document.createElement("dialog");
        dialog.className = "rename-dialog reset-dialog";
        dialog.innerHTML = `<form method="dialog" novalidate><span class="eyebrow">RESET PASSWORD</span><h2>Choose a new password</h2>
          <label>New password<input type="password" name="pw" minlength="6" required autocomplete="new-password"></label>
          <label>Repeat it<input type="password" name="pw2" minlength="6" required autocomplete="new-password"></label>
          <p class="form-message" aria-live="polite"></p><div><button class="btn btn-dark" value="save">Save new password</button></div></form>`;
        document.body.append(dialog);
        const f = $("form", dialog);
        f.addEventListener("submit", async (e) => {
          e.preventDefault();
          const out = $(".form-message", f);
          if (f.elements.pw.value.length < 6) { out.textContent = "Use at least 6 characters."; return; }
          if (f.elements.pw.value !== f.elements.pw2.value) { out.textContent = "The two passwords don’t match."; return; }
          try {
            await B().updatePassword(f.elements.pw.value);
            const user = await B().currentUser();
            if (user) await finishCloudLogin(user);
            location.href = "dashboard.html";
          } catch (err) { out.textContent = friendlyAuthError(err); }
        });
        dialog.showModal();
      };
      B().onPasswordRecovery(showReset);
      const user = await B().currentUser();
      if (params.has("reset") && user) { showReset(); return; }
      if (user && !read(STORAGE.session, null)) { // came back from the confirmation e-mail
        await finishCloudLogin(user);
        toast("Email confirmed – welcome!");
        setTimeout(() => { location.href = nextPage(); }, 500);
      } else if (params.has("confirmed")) msg.textContent = "Email confirmed. Log in to continue.";
    });
  }

  /* ---------- home page: playable demo ---------- */
  if ($("[data-demo-plan]")) initHeroDemo();

  function initHeroDemo() {
    const plan = $("[data-demo-plan]");
    const COLS = 24, ROWS = 13; // 48 × 26 ft plot, 1 cell = 2 ft
    const START = [
      { id: "living", name: "Living room", type: "living", cls: "room-living", x: 0, y: 0, w: 12, h: 6 },
      { id: "kitchen", name: "Kitchen", type: "kitchen", cls: "room-kitchen", x: 12, y: 0, w: 10, h: 6 },
      { id: "bedroom", name: "Bedroom", type: "bedroom", cls: "room-bed", x: 0, y: 6, w: 12, h: 7 },
      { id: "bath", name: "Bath", type: "bathroom", cls: "room-bath", x: 12, y: 6, w: 4, h: 4 },
      { id: "patio", name: "Patio", type: "balcony", cls: "room-patio", x: 16, y: 6, w: 6, h: 5 },
    ];
    let rooms = START.map((r) => ({ ...r }));
    let drag = null;
    const status = $("[data-demo-status]");
    const icon = $("[data-demo-icon]");
    const text = $("[data-demo-text]");
    const reset = $("[data-demo-reset]");

    plan.innerHTML = "";
    plan.classList.add("demo-live");
    $("[data-demo-area]").textContent = (COLS * 2 * ROWS * 2).toLocaleString("en-IN");
    plan.style.backgroundSize = `${100 / COLS}% ${100 / ROWS}%`;

    const els = rooms.map((room) => {
      const el = document.createElement("div");
      el.className = `plan-room demo-room ${room.cls}`;
      el.tabIndex = 0;
      el.setAttribute("role", "button");
      el.innerHTML = '<span></span><small></small>';
      $("span", el).textContent = room.name;
      $("small", el).textContent = `${room.w * 2}' × ${room.h * 2}'`;
      el.setAttribute("aria-label", `${room.name}. Drag, or use arrow keys to move.`);

      el.addEventListener("pointerdown", (event) => {
        if (event.button !== 0) return;
        const box = plan.getBoundingClientRect();
        drag = { room, el, id: event.pointerId, sx: event.clientX, sy: event.clientY, x: room.x, y: room.y, cw: box.width / COLS, ch: box.height / ROWS };
        el.setPointerCapture(event.pointerId);
        el.classList.add("dragging");
      });
      el.addEventListener("pointermove", (event) => {
        if (!drag || drag.el !== el || drag.id !== event.pointerId) return;
        moveTo(room, drag.x + Math.round((event.clientX - drag.sx) / drag.cw), drag.y + Math.round((event.clientY - drag.sy) / drag.ch));
      });
      const end = () => { if (drag?.el === el) { drag = null; el.classList.remove("dragging"); } };
      el.addEventListener("pointerup", end);
      el.addEventListener("pointercancel", end);
      el.addEventListener("keydown", (event) => {
        const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
        if (!d) return;
        event.preventDefault();
        moveTo(room, room.x + d[0], room.y + d[1]);
      });
      plan.append(el);
      return el;
    });

    function moveTo(room, x, y) {
      x = clamp(x, 0, COLS - room.w);
      y = clamp(y, 0, ROWS - room.h);
      if (x === room.x && y === room.y) return;
      room.x = x;
      room.y = y;
      update();
    }

    function update() {
      rooms.forEach((room, i) => {
        Object.assign(els[i].style, {
          left: `${(room.x / COLS) * 100}%`, top: `${(room.y / ROWS) * 100}%`,
          width: `${(room.w / COLS) * 100}%`, height: `${(room.h / ROWS) * 100}%`, right: "auto", bottom: "auto",
        });
      });
      const clashing = new Set();
      let pairs = 0;
      rooms.forEach((a, i) => rooms.slice(i + 1).forEach((b) => {
        if (overlaps(a, b)) { pairs++; clashing.add(a.id); clashing.add(b.id); }
      }));
      els.forEach((el, i) => el.classList.toggle("clash", clashing.has(rooms[i].id)));
      const ok = pairs === 0;
      const moved = rooms.some((r, i) => r.x !== START[i].x || r.y !== START[i].y);
      status.classList.toggle("is-ok", ok && moved);
      status.classList.toggle("is-warning", !ok);
      icon.textContent = !ok ? "!" : moved ? "✓" : "✳";
      text.textContent = !ok ? `${pairs === 1 ? "Two rooms overlap" : `${pairs} overlaps`} – move one` : moved ? "Plan checks out" : "Try it – drag a room";
      reset.hidden = !moved;
    }

    reset.addEventListener("click", () => {
      rooms.forEach((r, i) => { r.x = START[i].x; r.y = START[i].y; });
      update();
    });

    // Carry the demo layout into the real editor
    $("[data-demo-open]").addEventListener("click", () => {
      const projects = loadProjects();
      const now = new Date().toISOString();
      const project = {
        id: uid(),
        title: uniqueTitle("The Garden House", projects),
        template: 1,
        requirements: { width: COLS * 2, length: ROWS * 2, bedrooms: 1, bathrooms: 1, parking: false, balcony: true },
        rooms: rooms.map((r) => ({ id: `${r.type}-${r.id}`, name: r.name === "Bath" ? "Bathroom" : r.name, type: r.type, x: r.x, y: r.y, w: r.w, h: r.h, door: true })),
        created: now,
        updated: now,
      };
      projects.unshift(project);
      if (saveProjects(projects)) {
        write(STORAGE.current, project.id);
        location.href = "editor.html";
      }
    });

    update();
  }

  /* ---------- dashboard ---------- */
  if ($("[data-project-grid]")) initDashboard();

  function initDashboard() {
    $("[data-import-plan]").addEventListener("change", async (event) => {
      const file = event.target.files[0];
      event.target.value = "";
      if (!file) return;
      try {
        const plan = await window.BPPlanFiles.importPlan(file,sanitizeReq);
        const projects = loadProjects();
        const now = new Date().toISOString();
        const rules = window.BPCore.validate(plan);
        const score = rules.filter((r) => r.status === "pass").length;
        const project = {...plan,id:uid(),title:uniqueTitle(plan.title,projects),created:now,updated:now,score,checks:rules.length,valid:plan.rooms.length > 0 && score === rules.length};
        if (!saveProjects([project,...projects])) throw new Error("The browser could not save the imported plan.");
        render();
        toast("Plan imported.");
      } catch (error) { toast(error instanceof SyntaxError ? "Choose a valid JSON plan." : error.message); }
    });
    if (!loggedIn) $$("[data-user-name]").forEach((el) => { el.textContent = "there"; });
    const hour = new Date().getHours();
    $$("[data-greeting]").forEach((el) => { el.textContent = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening"; });

    const render = () => {
      const projects = loadProjects().sort((a, b) => String(b.updated).localeCompare(String(a.updated)));
      $("[data-project-count]").textContent = pad2(projects.length);
      $("[data-validated-count]").textContent = pad2(projects.filter((p) => p.valid).length);
      $("[data-room-total]").textContent = pad2(projects.reduce((sum, p) => sum + (p.rooms?.length || 0), 0));

      const grid = $("[data-project-grid]");
      $$(".project-card", grid).forEach((el) => el.remove());
      const newCard = $(".new-project-card", grid);
      const tones = ["preview-peach", "preview-green", "preview-lilac"];
      projects.forEach((project, index) => {
        const bedrooms = (project.rooms || []).filter((r) => typeKey(r.type) === "bedroom").length;
        const card = document.createElement("article");
        card.className = "project-card";
        card.innerHTML = `
          <div class="project-preview ${tones[index % tones.length]}">
            ${miniPlan(project)}
            <span class="project-status ${project.valid ? "status-done" : "status-draft"}">${project.valid ? "✓ Validated" : "In progress"}</span>
            <button class="project-delete" type="button" aria-label="Delete ${escapeHTML(project.title)}">✕</button>
          </div>
          <div class="project-meta">
            <div><h3>${escapeHTML(project.title)}</h3><p>${plural(bedrooms, "bedroom")} · ${relativeDay(project.updated)}</p></div>
            <select data-project-download aria-label="Download project"><option value="">Download…</option><option>JSON</option><option>PNG</option><option>PDF</option></select><a href="editor.html" class="round-arrow" aria-label="Open ${escapeHTML(project.title)}">↗</a>
          </div>`;
        $("[data-project-download]", card).addEventListener("change", async (event) => {
          const format = event.target.value;
          event.target.value = "";
          if (!format) return;
          try { await window.BPPlanFiles.exportPlan({...project, requirements:sanitizeReq(project.requirements)}, format); }
          catch { toast("Could not download the floor plan."); }
        });
        $(".round-arrow", card).addEventListener("click", () => write(STORAGE.current, project.id));
        $(".project-delete", card).addEventListener("click", () => {
          if (!window.confirm(`Delete “${project.title}”? This can’t be undone.`)) return;
          saveProjects(loadProjects().filter((p) => p.id !== project.id));
          if (read(STORAGE.current, null) === project.id) remove(STORAGE.current);
          toast("Project deleted.");
          render();
        });
        grid.insertBefore(card, newCard);
      });
      $("[data-empty-projects]").hidden = projects.length > 0;
    };
    render();
  }

  // Small scaled preview of a project's real room layout
  function miniPlan(project) {
    const req = sanitizeReq(project.requirements);
    const cols = Math.max(1, Math.floor(req.width / FEET_PER_CELL));
    const rows = Math.max(1, Math.floor(req.length / FEET_PER_CELL));
    const ratio = cols / rows;
    const h = 130;
    const w = clamp(Math.round(h * ratio), 70, 190);
    const rooms = (project.rooms || []).map((r) =>
      `<i class="mini-room mini-${typeKey(r.type)}" style="left:${(r.x / cols) * 100}%;top:${(r.y / rows) * 100}%;width:${(r.w / cols) * 100}%;height:${(r.h / rows) * 100}%"></i>`).join("");
    return `<div class="tiny-plan project-plan" style="width:${w}px;height:${h}px" aria-hidden="true">${rooms}</div>`;
  }

  /* ---------- requirements ---------- */
  const reqForm = $('[data-form="requirements"]');
  if (reqForm) {
    // namedItem(): form.elements.length is the number of fields, not the "length" input
    const field = (name) => reqForm.elements.namedItem(name);
    const saved = read(STORAGE.requirements, null);
    if (saved) {
      ["width", "length", "bedrooms", "bathrooms"].forEach((name) => { if (saved[name] != null) field(name).value = saved[name]; });
      ["parking", "balcony"].forEach((name) => { field(name).checked = Boolean(saved[name]); });
    }
    reqForm.addEventListener("submit", (event) => {
      event.preventDefault();
      const msg = $(".form-message", reqForm);
      msg.textContent = "";
      const width = Number(field("width").value);
      const length = Number(field("length").value);
      if (!Number.isFinite(width) || !Number.isFinite(length) || width < 15 || length < 15 || width > 200 || length > 200) {
        msg.textContent = "Please enter plot dimensions between 15 and 200 feet.";
        field(width < 15 || width > 200 || !Number.isFinite(width) ? "width" : "length").focus();
        return;
      }
      write(STORAGE.requirements, {
        width, length,
        bedrooms: Number(field("bedrooms").value),
        bathrooms: Number(field("bathrooms").value),
        parking: field("parking").checked,
        balcony: field("balcony").checked,
      });
      location.href = "templates.html";
    });

    const readReq = () => sanitizeReq({ width: Number(field("width").value), length: Number(field("length").value), bedrooms: Number(field("bedrooms").value), bathrooms: Number(field("bathrooms").value), parking: field("parking").checked, balcony: field("balcony").checked });
    // Skip the templates: open an empty plan with these requirements
    $("[data-start-blank]")?.addEventListener("click", () => {
      const width = Number(field("width").value), length = Number(field("length").value);
      if (!Number.isFinite(width) || !Number.isFinite(length) || width < 15 || length < 15 || width > 200 || length > 200) {
        $(".form-message", reqForm).textContent = "Please enter plot dimensions between 15 and 200 feet.";
        return;
      }
      const req = readReq();
      write(STORAGE.requirements, req);
      startBlank(req, "requirements.html");
    });

    // Let the AI design it: start an empty project and open the AI panel in the editor
    $("[data-ai-design]")?.addEventListener("click", async () => {
      const width = Number(field("width").value), length = Number(field("length").value);
      const req = sanitizeReq({ width, length, bedrooms: Number(field("bedrooms").value), bathrooms: Number(field("bathrooms").value), parking: field("parking").checked, balcony: field("balcony").checked });
      write(STORAGE.requirements, req);
      const brief = $("[data-ai-brief-text]")?.value.trim();
      if (brief) write("blueprint-ai-brief", brief); else remove("blueprint-ai-brief");
      const projects = loadProjects();
      const now = new Date().toISOString();
      const project = { id: uid(), title: uniqueTitle("My AI design", projects), template: 0, requirements: req, rooms: [], furniture: [], created: now, updated: now };
      projects.unshift(project);
      if (saveProjects(projects)) { write(STORAGE.current, project.id); location.href = "editor.html?ai=1"; }
    });
  }

  /* ---------- creating projects ---------- */
  async function createProject({ title, req, rooms = [], furniture = [], template = null, from = "dashboard.html" }) {
    const projects = loadProjects();
    const now = new Date().toISOString();
    const project = { id: uid(), title: uniqueTitle(title, projects), template, version: 3, requirements: req, rooms, furniture, created: now, updated: now };
    projects.unshift(project);
    if (!saveProjects(projects)) return false;
    write(STORAGE.current, project.id);
    location.href = "editor.html";
    return true;
  }
  // An empty plan with the current requirements – no template needed
  const startBlank = (req, from) => createProject({ title: "My blank plan", req: sanitizeReq(req), template: "blank", from });

  /* ---------- templates (data in js/templates.js) ---------- */
  const templateList = $("[data-template-list]");

  const previewCache = new Map();
  function showTemplatePreview(node) {
    const id = node.dataset.templatePreview;
    if (!previewCache.has(id)) {
      const T = window.BPTemplates;
      const t = T.TEMPLATES.find(template => template.id === id);
      if (!t) return;
      const need = T.footprintFt(t);
      const { project } = T.instantiate(t, { width: need.width, length: need.length }, {});
      previewCache.set(id, window.BPIso.plan(project, "Isometric cutaway of " + escapeHTML(t.title)));
    }
    node.innerHTML = previewCache.get(id);
  }

  const previewObserver = "IntersectionObserver" in window ? new IntersectionObserver((entries, observer) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      showTemplatePreview(entry.target);
      observer.unobserve(entry.target);
    }
  }, { rootMargin: "240px" }) : null;

  function observePreviews(container) {
    $$("[data-template-preview]", container).forEach((node) => {
      if (previewObserver) previewObserver.observe(node);
      else showTemplatePreview(node);
    });
  }

  if (window.BPTemplates && templateList) initTemplates();
  if (window.BPIso && !templateList) observePreviews(document);


  function initTemplates() {
    const T = window.BPTemplates;
    const req = sanitizeReq(read(STORAGE.requirements, null));
    const summary = $("[data-requirement-summary]");
    if (summary) {
      const extras = [req.parking && "parking", req.balcony && "outdoor space"].filter(Boolean);
      summary.innerHTML = `${req.width} × ${req.length} ft plot <span>·</span> ${plural(req.bedrooms, "bedroom")} <span>·</span> ${plural(req.bathrooms, "bathroom")}${extras.length ? ` <span>·</span> ${extras.join(" + ")}` : ""}`;
    }
    const ranked = T.recommend(req);
    const top = new Set(ranked.filter((r) => r.fits).slice(0, 3).map((r) => r.template.id));
    const FILTERS = [
      ["all", "All layouts", () => true],
      ["fits", "Fits my plot", (r) => r.fits],
      ["small", "Studio & 1 bed", (r) => r.template.beds <= 1],
      ["two", "2 bedrooms", (r) => r.template.beds === 2],
      ["three", "3 bedrooms", (r) => r.template.beds >= 3],
      ["office", "Home office", (r) => r.template.tags.includes("office")],
      ["accessible", "Accessible", (r) => r.template.tags.includes("accessible")],
      ["outdoor", "Courtyard & patio", (r) => r.template.tags.includes("courtyard") || r.template.tags.includes("l-shape") || r.template.tags.includes("court-outdoor")],
      ["diagnostic", "Diagnostic plans", (r) => r.template.tags.includes("diagnostic")],
      ["garage", "Garage", (r) => r.template.tags.includes("garage")],
    ];
    let active = "all", category = "all", limit = 18;
    const categoryPicker = $("[data-template-category]");
    const archetypes = new Map(T.TEMPLATES.filter(t => t.category).map(t => [t.category, t.tag]));
    categoryPicker.append(...Array.from(archetypes, ([value,label]) => new Option(label,value)));
    categoryPicker.append(new Option("Original layouts","original"));
    categoryPicker.addEventListener("change", () => { category = categoryPicker.value; limit = 18; render(); });
    const filterBar = $("[data-template-filters]");
    filterBar.innerHTML = FILTERS.map(([id, label, fn]) => `<button type="button" class="chip-button filter-chip" data-filter="${id}" aria-pressed="${id === active}">${label} <small>${ranked.filter(fn).length}</small></button>`).join("");

    function card({ template: t, fits }) {
      const need = T.footprintFt(t);
      const rec = top.has(t.id);
      const bigger = { width: Math.max(req.width, need.width), length: Math.max(req.length, need.length) };
      return `<article class="select-template-card${rec ? " recommended" : ""}${fits ? "" : " unfit"}" data-template-card="${t.id}">
        ${rec ? '<div class="recommend-ribbon">✳ RECOMMENDED</div>' : ""}
        <div class="select-plan"><span class="template-preview" data-template-preview="${t.id}"></span><span class="template-tag">${escapeHTML(t.tag)}</span></div>
        <div class="select-card-content">
          <div class="select-title"><div><span class="match-label">CONCEPTUAL LAYOUT</span><h2>${escapeHTML(t.title)}</h2></div><span class="bedroom-count">${t.beds ? String(t.beds).padStart(2, "0") : "ST"} <small>${t.beds === 0 ? "STUDIO" : t.beds === 1 ? "BED" : "BEDS"}</small></span></div>
          <p>${escapeHTML(t.blurb)}</p>
          <div class="template-specs"><span>⌂ ${t.beds ? plural(t.beds, "bedroom") : "Studio"}</span><span>◌ ${plural(t.baths, "bathroom")}</span><span>▧ ${(t.plotArea ?? T.builtArea(t)).toLocaleString()} sq ft${t.plotArea ? " plot" : ""}</span><span>⬚ needs ${need.width} × ${need.length} ft</span></div>
          ${fits ? "" : `<p class="fit-note">Needs at least a ${need.width} × ${need.length} ft plot – yours is ${req.width} × ${req.length} ft.</p>`}
          <button type="button" class="btn ${rec ? "btn-dark" : "btn-outline"} btn-full select-template" data-use-template="${t.id}" ${fits ? "" : `data-bigger="${bigger.width}x${bigger.length}"`}>${fits ? "Open in Editor" : `Use it on a ${bigger.width} × ${bigger.length} ft plot`} <span>↗</span></button>
        </div>
      </article>`;
    }
    function render() {
      const fn = FILTERS.find((f) => f[0] === active)[2];
      const shown = ranked.filter(r => fn(r) && (category === "all" || (r.template.category || "original") === category));
      $$("[data-template-preview]", templateList).forEach(node => previewObserver?.unobserve(node));
      templateList.innerHTML = (active === "all" && category === "all" ? `<article class="select-template-card blank-card"><div class="select-plan blank-plan"><span aria-hidden="true">＋</span></div><div class="select-card-content"><div class="select-title"><div><span class="match-label">NO TEMPLATE</span><h2>Start with a blank plan</h2></div></div><p>An empty ${req.width} × ${req.length} ft plot. Add rooms from the palette, or ask the AI architect to draw a layout for you.</p><button type="button" class="btn btn-outline btn-full" data-start-blank>Start blank <span>↗</span></button></div></article>` : "")
        + (shown.length ? shown.slice(0,limit).map(card).join("") : '<p class="empty-filter">No layouts match this filter.</p>');
      templateList.insertAdjacentHTML('beforeend', shown.length > limit ? '<div class="template-more"><button class="btn btn-outline" type="button" data-template-more>Show more layouts</button></div>' : '');
      observePreviews(templateList);
    }
    filterBar.addEventListener("click", (event) => {
      const b = event.target.closest("[data-filter]");
      if (!b) return;
      active = b.dataset.filter;
      limit = 18;
      $$("[data-filter]", filterBar).forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      render();
    });
    templateList.addEventListener("click", (event) => {
      if (event.target.closest("[data-template-more]")) {
        const after = templateList.querySelectorAll("[data-template-card]").length;
        limit += 18;
        render();
        templateList.querySelectorAll("[data-template-card]")[after]?.querySelector("button")?.focus();
        return;
      }
      if (event.target.closest("[data-start-blank]")) { startBlank(req, "templates.html"); return; }
      const b = event.target.closest("[data-use-template]");
      if (!b) return;
      const t = T.TEMPLATES.find((x) => x.id === b.dataset.useTemplate);
      let useReq = { ...req };
      if (b.dataset.bigger) { const [w, l] = b.dataset.bigger.split("x").map(Number); useReq = { ...req, width: w, length: l }; }
      const res = T.instantiate(t, useReq, {});
      if (!res.fits) { toast("This layout doesn’t fit the plot."); return; }
      createProject({ title: t.title, req: useReq, rooms: res.rooms, furniture: res.furniture, template: t.id, from: "templates.html" });
    });
    render();
  }

  /* ---------- shared helpers for the editor (js/editor.js) ---------- */
  window.BP = {
    hashPassword, STORAGE, read, write, remove, toast, uid, escapeHTML, clamp, plural, $, $$,
    loadProjects, saveProjects, uniqueTitle, sanitizeReq, loggedIn, createProject, startBlank,
  };
})();

/* Editorial interactions. Application actions continue to use their original controls. */
document.addEventListener?.("DOMContentLoaded", () => {
  const one = (selector, parent = document) => parent.querySelector(selector);
  const all = (selector, parent = document) => Array.from(parent.querySelectorAll(selector));
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const behavior = () => reduced.matches ? "instant" : "smooth";
  const frame = callback => {
    let queued = false;
    return () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => { queued = false; callback(); });
    };
  };
  function setupStory(scene) {
    const buttons = all("[data-stage]", scene);
    const frames = all(".story-drawing img", scene);
    const rooms = all("[data-map-room]", scene);
    const head = one("h1", scene);
    let active = -1;

    function show(index) {
      if (index === active) return;
      active = index;
      const [first, accent] = buttons[index].dataset.title.split("|");
      const em = document.createElement("em");
      em.textContent = accent;
      head.replaceChildren(first, em);
      one(".story-description", scene).textContent = buttons[index].dataset.description;
      one("[data-story-check]", scene).textContent = index === 4 ? "6 / 6 passed" : "Pending";
      one("[data-story-stage]", scene).textContent = "0" + (index + 1) + " / 05";
      buttons.forEach((b, i) => b.setAttribute("aria-pressed", String(i === index)));
      frames.forEach((img, i) => {
        img.classList.toggle("is-current", i === index);
        img.setAttribute("aria-hidden", String(i !== index));
      });
      rooms.forEach((room, i) => room.classList.toggle("lit", i < Math.ceil(index * rooms.length / 4)));
      if (!reduced.matches) head.animate?.([{opacity:.15, transform:"translateY(8px)"},{opacity:1, transform:"none"}],{duration:330});
      document.dispatchEvent(new CustomEvent("blueprint:stage-visible", {detail:index}));
    }
    document.addEventListener("blueprint:select-stage", event => {
      show(event.detail);
      scene.classList.toggle("drawing-open", event.detail > 0);
    });
    show(0);
  }
  const story = one(".build-scene");
  if (story) setupStory(story);

  function setupCarousel(track) {
    const cards = Array.from(track.children);
    const controls = document.createElement("div");
    controls.className = "carousel-nav";
    const prev = document.createElement("button");
    const next = document.createElement("button");
    const count = document.createElement("output");
    const name = track.closest("section").id;
    for (const [button,delta] of [[prev,-1],[next,1]]) {
      button.type = "button";
      button.textContent = delta < 0 ? "←" : "→";
      button.setAttribute("aria-label", (delta < 0 ? "Previous " : "Next ") + name + " card");
      button.addEventListener("click", () => center(Math.max(0,Math.min(cards.length-1,current+delta))));
    }
    controls.append(prev,count,next);
    track.after(controls);
    let current = 0;
    function center(index, motion = behavior()) {
      track.scrollTo({left:track.scrollLeft + cards[index].getBoundingClientRect().left + cards[index].getBoundingClientRect().width / 2 - track.getBoundingClientRect().left - track.clientWidth / 2, behavior:motion});
    }
    function sync() {
      const middle = track.getBoundingClientRect().left + track.clientWidth / 2;
      const offsets = cards.map(card => { const r=card.getBoundingClientRect(); return Math.abs(r.left+r.width/2-middle); });
      current = offsets.indexOf(Math.min(...offsets));
      cards.forEach((card,i)=>card.classList.toggle("in-focus",i===current));
      prev.disabled = !current;
      next.disabled = current === cards.length - 1;
      count.value = String(current+1).padStart(2,"0")+" / "+String(cards.length).padStart(2,"0");
    }
    track.addEventListener("scroll",frame(sync),{passive:true});
    addEventListener("resize",frame(sync));
    let drag;
    track.addEventListener("pointerdown",e=>{
      if(e.pointerType!=="mouse" || e.button!==0 || e.target.closest("a,button"))return;
      drag={x:e.clientX,left:track.scrollLeft};
      track.setPointerCapture(e.pointerId);
      track.classList.add("dragging");
    });
    track.addEventListener("pointermove",e=>{if(drag)track.scrollLeft=drag.left+drag.x-e.clientX;});
    track.addEventListener("lostpointercapture",()=>{if(drag){drag=null;track.classList.remove("dragging");sync();center(current);}});
    track.addEventListener("focusin",e=>{const i=cards.indexOf(e.target.closest("article"));if(i>=0)center(i);});
    center(Math.floor(cards.length/2),"instant");
    sync();
  }
  all("#features .feature-grid,#templates .template-grid").forEach(setupCarousel);

  const form = one(".requirements-form");
  if (form) {
    const steps=all(".wizard-step",form), buttons=all("[data-wizard-tab]",form);
    const submit=one('[type="submit"]',form), width=form.elements.namedItem("width"), length=form.elements.namedItem("length");
    let current=0;
    function switchStep(n,focus=false) {
      if(n===1){
        const invalid=[width,length].find(el=>!el.validity.valid);
        if(invalid){switchStep(0);invalid.reportValidity();return;}
      }
      current=n;
      steps.forEach((step,i)=>step.hidden=i!==n);
      buttons.forEach((btn,i)=>btn.setAttribute("aria-pressed",String(i===n)));
      submit.hidden=n===0;
      if(focus)one("input,select",steps[n])?.focus({preventScroll:true});
    }
    function area(){
      const valid=[width,length].every(el=>el.value && el.validity.valid);
      one("[data-live-area]").textContent=valid?(Number(width.value)*Number(length.value)).toLocaleString()+" sq ft":"Enter plot dimensions";
    }
    buttons.forEach((btn,i)=>btn.addEventListener("click",()=>switchStep(i,true)));
    one(".wizard-next",form).addEventListener("click",()=>switchStep(1,true));
    form.addEventListener("submit",e=>{if(current===0){e.preventDefault();e.stopImmediatePropagation();switchStep(1,true);}},true);
    form.addEventListener("input",area);
    switchStep(0);
    area();
  }

  function addIndicator(group) {
    group.classList.add("pill-track");
    const update=frame(()=>{
      const active=one('[aria-selected="true"],[aria-pressed="true"],.active',group);
      if(!active || !active.offsetWidth){group.style.setProperty("--pw","0px");return;}
      group.style.setProperty("--px",active.offsetLeft+"px");
      group.style.setProperty("--py",active.offsetTop+"px");
      group.style.setProperty("--pw",active.offsetWidth+"px");
      group.style.setProperty("--ph",active.offsetHeight+"px");
    });
    new MutationObserver(update).observe(group,{childList:true,subtree:true,attributes:true,attributeFilter:["class","aria-pressed","aria-selected"]});
    new ResizeObserver(update).observe(group);
    document.fonts?.ready.then(update);
    update();
  }
const category = one("[data-template-category]");
  if (category) {
    const pills = document.createElement("div");
    pills.className = "category-pills";
    pills.setAttribute("role", "group");
    pills.setAttribute("aria-label", "Layout category");
    for (const option of category.options) {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = option.text;
      b.value = option.value;
      b.addEventListener("click", () => {
        category.value = b.value;
        category.dispatchEvent(new Event("change", {bubbles:true}));
      });
      pills.append(b);
    }
    const syncCategory = () => {
      for (const b of pills.children) b.setAttribute("aria-pressed", String(b.value === category.value));
    };
    category.closest("label").after(pills);
    category.addEventListener("change", syncCategory);
    syncCategory();
  }
  const collapse = one(".inspector-collapse");
  if (collapse) {
    collapse.addEventListener("click", () => {
      const closed = one(".editor-layout").classList.toggle("inspector-collapsed");
      collapse.setAttribute("aria-expanded", String(!closed));
      collapse.setAttribute("aria-label", closed ? "Expand inspector" : "Collapse inspector");
      collapse.lastElementChild.textContent = closed ? "‹" : "›";
    });
  }

  all(".category-pills,.main-nav,.app-nav,.palette-tabs,.inspector-tabs,.template-filters,.wizard-tabs,.seg[role=tablist]").forEach(addIndicator);
  const nav=one(".main-nav");
  if(nav){
    const links=all("a",nav);
    const sections=links.map(a=>a.hash && document.getElementById(a.hash.slice(1)));
    const sync=frame(()=>{
      let active=0;
      sections.forEach((el,i)=>{if(el && el.getBoundingClientRect().top<innerHeight*.45)active=i;});
      links.forEach((a,i)=>{a.classList.toggle("active",i===active);if(i===active)a.setAttribute("aria-current","location");else a.removeAttribute("aria-current");});
    });
    addEventListener("scroll",sync,{passive:true});
    sync();
  }

  const bar=one(".context-bar");
  if(bar){
    const canvas=one("#floorplan-canvas");
    const inspect=one('[data-tab="room"]');
    const sync=frame(()=>{
      const furniture=one(".furn.selected",canvas),rooms=all(".canvas-room.selected",canvas);
      bar.hidden=!furniture && rooms.length===0;
      one("[data-context-label]",bar).textContent=furniture?"Furniture selected":rooms.length===1?(one(".room-name",rooms[0])?.textContent || "Room selected"):rooms.length+" rooms";
    });
    new MutationObserver(sync).observe(canvas,{subtree:true,childList:true,attributes:true,attributeFilter:["class"]});
    bar.addEventListener("click",e=>{
      const action=e.target.closest("button")?.dataset.context;
      if(action==="inspect"){if(one(".inspector-collapse")?.getAttribute("aria-expanded")==="false")one(".inspector-collapse").click();inspect.click();inspect.focus();inspect.scrollIntoView({block:"nearest",behavior:behavior()});}
      if(action==="delete")one("[data-delete-selection]").click();
    });
    sync();
  }
  let leaving=false;
  addEventListener("pageshow",()=>{leaving=false;document.documentElement.classList.remove("leaving");});
  document.addEventListener("click",e=>{
    const a=e.target.closest?.("a[href]");
    if(!a || e.defaultPrevented || e.button!==0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.hasAttribute("download") || (a.target && a.target!=="_self") || a.hasAttribute("data-logout") || reduced.matches)return;
    const url=new URL(a.href,location.href);
    if(url.origin!==location.origin || !/\/(?:index|templates|requirements|editor|dashboard|login|signup|profile)\.html$/.test(url.pathname))return;
    if(a.getAttribute("href").startsWith("#") || (url.pathname===location.pathname && url.search===location.search && url.hash))return;
    e.preventDefault();
    if(leaving)return;
    leaving=true;
    document.documentElement.classList.add("leaving");
    setTimeout(()=>location.assign(url.href),350);
  });
});


document.addEventListener?.("DOMContentLoaded", () => {
  const header = document.querySelector(".site-header");
  if (!header) return;
  const buttons = [...header.querySelectorAll(".panel-trigger")];
  const panels = buttons.map(b => document.getElementById(b.getAttribute("aria-controls")));
  const mobile = header.querySelector(".menu-toggle");
  const nav = header.querySelector(".main-nav");
  let active = -1, timer, pinned = false;
  function select(index) {
    clearTimeout(timer);
    if (active !== index) pinned = false;
    active = index;
    buttons.forEach((b,i) => {
      b.setAttribute("aria-expanded",String(i===index));
      panels[i].inert = i!==index;
      panels[i].classList.toggle("shown",i===index);
    });
    header.classList.toggle("sheet-open",index>=0);
  }
  buttons.forEach((button,i) => {
    button.addEventListener("pointerenter",e => {
      if (e.pointerType==="mouse" && !nav.classList.contains("open")) select(i);
    });
    button.addEventListener("click",e => {
      if (active===i && pinned) { select(-1); return; }
      select(i);
      pinned=true;
      if (e.detail===0) panels[i].querySelector(".sheet-close").focus();
    });
    panels[i].querySelector(".sheet-close").addEventListener("click",() => {
      select(-1); button.focus();
    });
  });
  header.addEventListener("pointerleave",() => {
    if (!pinned && !panels[active]?.contains(document.activeElement)) timer=setTimeout(()=>select(-1),140);
  });
  header.addEventListener("pointerenter",()=>clearTimeout(timer));
  header.addEventListener("focusout",e => { if(e.relatedTarget && !header.contains(e.relatedTarget)) select(-1); });
  document.addEventListener("pointerdown",e=>{if(!header.contains(e.target))select(-1);});
  document.addEventListener("keydown",e=>{
    if(e.key==="Escape" && active>=0){const b=buttons[active];select(-1);b.focus();}
  });
  mobile.addEventListener("click",()=>select(-1));
  header.addEventListener("click", e=>{
    if(e.target.closest(".nav-sheet a")){
      select(-1);nav.classList.remove("open");mobile.setAttribute("aria-expanded","false");
    }
  });
});
