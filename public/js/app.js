// ElectroMemoria MARÍN REBT PRO — Frontend Nativo Vercel (sin Streamlit)
const TOKEN_KEY = "em_vercel_token";
const USER_KEY = "em_vercel_user";

const $ = (id) => document.getElementById(id);

async function apiPost(url, body) {
  const tok = localStorage.getItem(TOKEN_KEY) || "";
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${tok}` },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: "Error en servidor" }));
    throw new Error(err.error || `HTTP ${res.status}`);
  }
  return res;
}

async function apiGet(url) {
  const tok = localStorage.getItem(TOKEN_KEY) || "";
  const res = await fetch(url, { headers: { Authorization: `Bearer ${tok}` } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

function toggleTheme() {
  document.body.classList.toggle("light-mode");
}

function showApp(user) {
  $("login-view").classList.add("hidden");
  $("app-shell").classList.remove("hidden");
  if (user) {
    $("user-name").textContent = user.nombre || user.email;
    $("user-meta").textContent = `${user.licencia || "REBT-30"} • ${user.email || ""}`;
  }
  renderView("dashboard");
}

function showLogin() {
  $("app-shell").classList.add("hidden");
  $("login-view").classList.remove("hidden");
}

async function initAuth() {
  const params = new URLSearchParams(window.location.search);
  const gtoken = params.get("gtoken");
  const authErr = params.get("auth_error");

  if (gtoken) {
    const userObj = {
      email: params.get("gemail") || "",
      nombre: params.get("gname") || "Álvaro Marín",
      licencia: "REBT-30/15892",
    };
    localStorage.setItem(TOKEN_KEY, gtoken);
    localStorage.setItem(USER_KEY, JSON.stringify(userObj));
    window.history.replaceState({}, document.title, "/");
    showApp(userObj);
    return;
  }

  if (authErr) {
    window.history.replaceState({}, document.title, "/");
    showLogin();
    const msg = authErr === "unauthorized"
      ? "⛔ Acceso denegado: esta aplicación está restringida únicamente a tu cuenta autorizada."
      : "⚠️ No se pudo completar el inicio de sesión con Google.";
    $("login-error").textContent = msg;
    $("login-error").classList.remove("hidden");
    return;
  }

  const tok = localStorage.getItem(TOKEN_KEY);
  const userRaw = localStorage.getItem(USER_KEY);
  if (tok && userRaw) {
    try {
      const check = await apiGet("/api/auth/verify");
      if (check.authenticated) {
        showApp(JSON.parse(userRaw));
        return;
      }
    } catch (_) {}
  }
  showLogin();
}

// --- VISTAS ---
function renderView(view) {
  document.querySelectorAll(".nav-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.view === view);
  });
  $("sidebar").classList.remove("open");

  const c = $("view-container");
  if (view === "dashboard") return renderDashboard(c);
  if (view === "calculo-rapido") return renderCalculoRapido(c);
  if (view === "prevision") return renderPrevision(c);
  if (view === "lga") return renderLGA(c);
  if (view === "di") return renderDI(c);
  if (view === "irve") return renderIRVE(c);
  if (view === "fotovoltaica") return renderFotovoltaica(c);
  if (view === "mtd-anexo4") return renderMtdAnexo4(c);
  if (view === "precios") return renderPrecios(c);
  if (view === "tablas") return renderTablas(c);
  if (view === "radar-boe") return renderRadarBOE(c);
}

function renderDashboard(c) {
  c.innerHTML = `
    <h1 class="page-title">⚡ Panel de Control — ElectroMemoria MARÍN</h1>
    <p class="page-desc">Versión Web Nativa en Vercel (Python Serverless + HTML/JS). Cálculos instantáneos sin recargas de Streamlit.</p>
    <div class="kpi-grid">
      <div class="kpi-card"><div class="kpi-label">MOTOR REBT</div><div class="kpi-val">RD 842/2002</div><div class="kpi-sub">100% Oficial</div></div>
      <div class="kpi-card"><div class="kpi-label">CÁLCULOS</div><div class="kpi-val">7 Módulos</div><div class="kpi-sub">BT-10 / 14 / 15 / 19 / 52</div></div>
      <div class="kpi-card"><div class="kpi-label">CATÁLOGO</div><div class="kpi-val">446 Artículos</div><div class="kpi-sub">Precios actualizados</div></div>
      <div class="kpi-card"><div class="kpi-label">PLATAFORMA</div><div class="kpi-val">Vercel Ready</div><div class="kpi-sub">Cero Streamlit</div></div>
    </div>
    <div class="panel">
      <h3>Accesos Directos</h3>
      <div class="btn-row">
        <button class="btn btn-primary" onclick="renderView('calculo-rapido')">⚡ Cálculo Rápido (CDT &amp; Icc)</button>
        <button class="btn btn-outline" onclick="renderView('prevision')">🏢 Previsión de Cargas</button>
        <button class="btn btn-outline" onclick="renderView('lga')">🔌 Línea General (LGA)</button>
        <button class="btn btn-outline" onclick="renderView('di')">🔌 Derivación Individual</button>
        <button class="btn btn-outline" onclick="renderView('irve')">🚗 Recarga IRVE</button>
        <button class="btn btn-outline" onclick="renderView('fotovoltaica')">☀️ Solar Fotovoltaica</button>
        <button class="btn btn-outline" onclick="renderView('mtd-anexo4')">🏛️ MTD Anexo IV</button>
        <button class="btn btn-outline" onclick="renderView('precios')">💰 Catálogo Precios</button>
      </div>
    </div>
  `;
}

function renderCalculoRapido(c) {
  c.innerHTML = `
    <h1 class="page-title">⚡ Cálculo Rápido de Líneas (CDT, Calentamiento e Icc)</h1>
    <p class="page-desc">Dimensionamiento según ITC-BT-19 y UNE-HD 60364-5-52 con generación de informe PDF.</p>
    <div class="panel">
      <div class="form-grid">
        <label>Plantilla rápida
          <select id="cr-preset">
            <option value="custom">Personalizado</option>
            <option value="c1" selected>C1 - Alumbrado (2300 W, 18 m, 3%)</option>
            <option value="c2">C2 - Tomas Uso General (3450 W, 20 m, 3%)</option>
            <option value="c3">C3 - Cocina / Horno (5400 W, 14 m, 3%)</option>
            <option value="c9">C9 - Climatización (5750 W, 16 m, 3%)</option>
          </select>
        </label>
        <label>Sistema
          <select id="cr-sistema">
            <option>Monofásico (230V)</option>
            <option>Trifásico (400V)</option>
          </select>
        </label>
        <label>Potencia (W)<input type="number" id="cr-pot" value="2300" step="100" /></label>
        <label>Longitud (m)<input type="number" id="cr-long" value="18" step="1" /></label>
        <label>cos φ<input type="number" id="cr-cos" value="0.9" step="0.05" min="0.5" max="1" /></label>
        <label>Material
          <select id="cr-mat"><option value="cobre">Cobre</option><option value="aluminio">Aluminio</option></select>
        </label>
        <label>Aislamiento
          <select id="cr-aisl"><option>XLPE / EPR (90ºC)</option><option>PVC (70ºC)</option></select>
        </label>
        <label>Método Instalación
          <select id="cr-met">
            <option>B1 (Bajo tubo empotrado)</option>
            <option>B2 (Bajo tubo en superficie)</option>
            <option>C (Multiconductor en pared)</option>
            <option>D (Cables enterrados bajo tubo)</option>
          </select>
        </label>
        <label>CDT Máxima (%)<input type="number" id="cr-cdt" value="3.0" step="0.5" /></label>
        <label>Icc Origen (kA)<input type="number" id="cr-icc" value="10.0" step="0.5" /></label>
      </div>
      <div class="btn-row">
        <button class="btn btn-primary" id="cr-calc-btn">🚀 Calcular Línea REBT</button>
        <button class="btn btn-outline" id="cr-pdf-btn">🖨️ Descargar Informe PDF</button>
      </div>
    </div>
    <div id="cr-res"></div>
  `;

  const presets = {
    c1: { pot: 2300, long: 18, cos: 0.9, cdt: 3.0 },
    c2: { pot: 3450, long: 20, cos: 0.85, cdt: 3.0 },
    c3: { pot: 5400, long: 14, cos: 0.9, cdt: 3.0 },
    c9: { pot: 5750, long: 16, cos: 0.85, cdt: 3.0 },
  };
  $("cr-preset").onchange = () => {
    const p = presets[$("cr-preset").value];
    if (p) {
      $("cr-pot").value = p.pot;
      $("cr-long").value = p.long;
      $("cr-cos").value = p.cos;
      $("cr-cdt").value = p.cdt;
    }
  };

  const getPayload = () => ({
    sistema: $("cr-sistema").value,
    potencia_w: Number($("cr-pot").value),
    longitud: Number($("cr-long").value),
    cos_phi: Number($("cr-cos").value),
    material: $("cr-mat").value,
    aislamiento: $("cr-aisl").value,
    metodo: $("cr-met").value,
    cdt_lim: Number($("cr-cdt").value),
    icc_orig_ka: Number($("cr-icc").value),
  });

  const ejecutar = async () => {
    try {
      const r = await (await apiPost("/api/calc/rapido", getPayload())).json();
      $("cr-res").innerHTML = `
        <div class="kpi-grid">
          <div class="kpi-card"><div class="kpi-label">Intensidad Ib</div><div class="kpi-val">${r.ib_a} A</div><div class="kpi-sub">PIA ${r.pia_a} A</div></div>
          <div class="kpi-card"><div class="kpi-label">Sección Óptima</div><div class="kpi-val">${r.s_optima_mm2} mm²</div><div class="kpi-sub">Iz = ${r.iz_admisible_a} A</div></div>
          <div class="kpi-card"><div class="kpi-label">Caída Tensión</div><div class="kpi-val">${r.dv_porcentaje}%</div><div class="kpi-sub">${r.dv_voltios} V (Lím ${r.cdt_limite}%)</div></div>
          <div class="kpi-card"><div class="kpi-label">Icc Final</div><div class="kpi-val">${r.icc_fin_a} A</div><div class="kpi-sub">${r.icc_fin_ka} kA</div></div>
        </div>
        <div class="alert ${r.cumple_cdt && r.cumple_iz ? "alert-ok" : "alert-warn"}">
          ${r.cumple_cdt && r.cumple_iz ? "✅ CONFORME REBT: Sección y protecciones válidas." : "⚠️ Revisa sección o caída de tensión."}
          ${r.disparo_magnetico_ok ? " | ✅ Disparo magnético garantizado." : " | ⚠️ Icc baja para disparo magnético."}
        </div>
      `;
    } catch (e) {
      $("cr-res").innerHTML = `<div class="alert alert-error">${e.message}</div>`;
    }
  };

  $("cr-calc-btn").onclick = ejecutar;
  $("cr-pdf-btn").onclick = async () => {
    const res = await apiPost("/api/pdf/rapido", getPayload());
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "Informe_REBT_ElectroMemoria.pdf";
    a.click();
    URL.revokeObjectURL(url);
  };
  ejecutar();
}

function renderPrevision(c) {
  c.innerHTML = `
    <h1 class="page-title">🏢 Previsión de Cargas del Edificio (Pt — ITC-BT-10)</h1>
    <p class="page-desc">Cálculo oficial de potencia total prevista para viviendas, locales, servicios generales y garaje con IRVE.</p>
    <div class="panel">
      <div class="form-grid">
        <label>Nº Viviendas Grado Básico (5.750 W)<input type="number" id="pv-viv-bas" value="6" min="0" /></label>
        <label>Nº Viviendas Grado Elevado (9.200 W)<input type="number" id="pv-viv-ele" value="2" min="0" /></label>
        <label>Superficie Locales (m²)<input type="number" id="pv-loc-m2" value="120" min="0" /></label>
        <label>Servicios Generales (W)<input type="number" id="pv-serv" value="5200" min="0" /></label>
        <label>Superficie Garaje (m²)<input type="number" id="pv-gar-m2" value="240" min="0" /></label>
        <label>Plazas Garaje con IRVE<input type="number" id="pv-irve" value="10" min="0" /></label>
      </div>
      <div class="btn-row"><button class="btn btn-primary" id="pv-btn">📊 Calcular Potencia Total (Pt)</button></div>
    </div>
    <div id="pv-res"></div>
  `;
  const run = async () => {
    const payload = {
      viviendas: [
        { qty: Number($("pv-viv-bas").value), pot: 5750, nocturna: false },
        { qty: Number($("pv-viv-ele").value), pot: 9200, nocturna: false },
      ],
      locales: Number($("pv-loc-m2").value) > 0 ? [{ superficie: Number($("pv-loc-m2").value), qty: 1 }] : [],
      servicios: [{ potencia: Number($("pv-serv").value), qty: 1, factor: 1.0 }],
      garaje: { sup: Number($("pv-gar-m2").value), plazas_irve: Number($("pv-irve").value), spl: false },
    };
    const r = await (await apiPost("/api/calc/prevision", payload)).json();
    $("pv-res").innerHTML = `
      <div class="kpi-grid">
        <div class="kpi-card"><div class="kpi-label">P1 Viviendas</div><div class="kpi-val">${r.p1_viviendas_w.toLocaleString()} W</div><div class="kpi-sub">Coef. k = ${r.coef_simultaneidad_k}</div></div>
        <div class="kpi-card"><div class="kpi-label">P2 Locales</div><div class="kpi-val">${r.p2_locales_w.toLocaleString()} W</div><div class="kpi-sub">100 W/m²</div></div>
        <div class="kpi-card"><div class="kpi-label">P3 + P4 Serv/Garaje</div><div class="kpi-val">${(r.p3_servicios_w + r.p4_garajes_w).toLocaleString()} W</div><div class="kpi-sub">Incl. IRVE</div></div>
        <div class="kpi-card"><div class="kpi-label">TOTAL Pt (400V)</div><div class="kpi-val">${r.pt_total_kw} kW</div><div class="kpi-sub">Ib = ${r.ib_400v_a} A</div></div>
      </div>
    `;
  };
  $("pv-btn").onclick = run;
  run();
}

function renderLGA(c) {
  c.innerHTML = `
    <h1 class="page-title">🔌 Línea General de Alimentación — LGA (ITC-BT-14)</h1>
    <p class="page-desc">Cálculo trifásico 400V con verificación de fusible de cabecera (In ≤ 0.91·Iz) y caída de tensión (0.5% o 1.0%).</p>
    <div class="panel">
      <div class="form-grid">
        <label>Potencia Prevista Pt (W)<input type="number" id="lga-pot" value="76874" step="500" /></label>
        <label>Longitud LGA (m)<input type="number" id="lga-long" value="15" step="1" /></label>
        <label>Material<select id="lga-mat"><option value="cobre">Cobre</option><option value="aluminio">Aluminio</option></select></label>
        <label>Límite CDT (%)<select id="lga-cdt"><option value="0.5">0.5% (Contadores concentrados)</option><option value="1.0">1.0% (Centralizaciones parciales)</option></select></label>
      </div>
      <div class="btn-row"><button class="btn btn-primary" id="lga-btn">⚡ Calcular LGA</button></div>
    </div>
    <div id="lga-res"></div>
  `;
  const run = async () => {
    const r = await (await apiPost("/api/calc/lga", {
      potencia_w: Number($("lga-pot").value),
      longitud: Number($("lga-long").value),
      material: $("lga-mat").value,
      cdt_lim: Number($("lga-cdt").value),
    })).json();
    $("lga-res").innerHTML = `
      <div class="kpi-grid">
        <div class="kpi-card"><div class="kpi-label">Intensidad Ib</div><div class="kpi-val">${r.ib_a} A</div><div class="kpi-sub">Fusible In ${r.in_fusible_a} A</div></div>
        <div class="kpi-card"><div class="kpi-label">Sección Óptima</div><div class="kpi-val">${r.s_optima_mm2} mm²</div><div class="kpi-sub">Iz = ${r.iz_a} A</div></div>
        <div class="kpi-card"><div class="kpi-label">CDT Real</div><div class="kpi-val">${r.dv_porcentaje}%</div><div class="kpi-sub">Límite ${r.cdt_limite}%</div></div>
      </div>
      <div class="alert ${r.cumple ? "alert-ok" : "alert-warn"}">${r.cumple ? "✅ LGA conforme con ITC-BT-14." : "⚠️ Supera límite reglamentario."}</div>
    `;
  };
  $("lga-btn").onclick = run;
  run();
}

function renderDI(c) {
  c.innerHTML = `
    <h1 class="page-title">🔌 Derivación Individual — DI (ITC-BT-15)</h1>
    <p class="page-desc">Sección mínima 6 mm² Cu, cable libre de halógenos AS (RZ1-K), cálculo por calentamiento y CDT.</p>
    <div class="panel">
      <div class="form-grid">
        <label>Sistema<select id="di-sis"><option>Monofásico (230V)</option><option>Trifásico (400V)</option></select></label>
        <label>Potencia (W)<input type="number" id="di-pot" value="9200" step="100" /></label>
        <label>Longitud (m)<input type="number" id="di-long" value="22" step="1" /></label>
        <label>Límite CDT (%)<select id="di-cdt"><option value="1.0">1.0% (Contadores concentrados)</option><option value="0.5">0.5% (Centralizaciones parciales)</option><option value="1.5">1.5% (Vivienda unifamiliar)</option></select></label>
      </div>
      <div class="btn-row"><button class="btn btn-primary" id="di-btn">⚡ Calcular DI</button></div>
    </div>
    <div id="di-res"></div>
  `;
  const run = async () => {
    const r = await (await apiPost("/api/calc/di", {
      sistema: $("di-sis").value,
      potencia_w: Number($("di-pot").value),
      longitud: Number($("di-long").value),
      cdt_lim: Number($("di-cdt").value),
    })).json();
    $("di-res").innerHTML = `
      <div class="kpi-grid">
        <div class="kpi-card"><div class="kpi-label">Intensidad Ib</div><div class="kpi-val">${r.ib_a} A</div><div class="kpi-sub">IGA ${r.iga_a} A</div></div>
        <div class="kpi-card"><div class="kpi-label">Sección Óptima</div><div class="kpi-val">${r.s_optima_mm2} mm²</div><div class="kpi-sub">Iz = ${r.iz_a} A</div></div>
        <div class="kpi-card"><div class="kpi-label">CDT Real</div><div class="kpi-val">${r.dv_porcentaje}%</div><div class="kpi-sub">Límite ${r.cdt_limite}%</div></div>
      </div>
      <div class="alert ${r.cumple ? "alert-ok" : "alert-warn"}">${r.cumple ? "✅ Derivación Individual conforme con ITC-BT-15." : "⚠️ Revisar sección."}</div>
    `;
  };
  $("di-btn").onclick = run;
  run();
}

function renderIRVE(c) {
  c.innerHTML = `
    <h1 class="page-title">🚗 Punto de Recarga Vehículo Eléctrico — IRVE (ITC-BT-52)</h1>
    <p class="page-desc">Dimensionamiento de línea y protecciones obligatorias según esquema de instalación.</p>
    <div class="panel">
      <div class="form-grid">
        <label>Esquema ITC-BT-52
          <select id="irve-esq">
            <option value="Esquema 2">Esquema 2 (Contador vivienda - Lím CDT 5%)</option>
            <option value="Esquema 4a">Esquema 4a (Vivienda unifamiliar - Lím CDT 1%)</option>
            <option value="Esquema 1">Esquema 1 (Colectivo - Lím CDT 1%)</option>
          </select>
        </label>
        <label>Potencia Cargador (W)<input type="number" id="irve-pot" value="7360" step="100" /></label>
        <label>Longitud (m)<input type="number" id="irve-long" value="25" step="1" /></label>
        <label>Sistema<select id="irve-sis"><option>Monofásico (230V)</option><option>Trifásico (400V)</option></select></label>
      </div>
      <div class="btn-row"><button class="btn btn-primary" id="irve-btn">🚗 Calcular Línea IRVE</button></div>
    </div>
    <div id="irve-res"></div>
  `;
  const run = async () => {
    const r = await (await apiPost("/api/calc/irve", {
      esquema: $("irve-esq").value,
      potencia_w: Number($("irve-pot").value),
      longitud: Number($("irve-long").value),
      sistema: $("irve-sis").value,
    })).json();
    $("irve-res").innerHTML = `
      <div class="kpi-grid">
        <div class="kpi-card"><div class="kpi-label">Intensidad Ib</div><div class="kpi-val">${r.ib_a} A</div><div class="kpi-sub">PIA ${r.pia_a} A</div></div>
        <div class="kpi-card"><div class="kpi-label">Sección Óptima</div><div class="kpi-val">${r.s_optima_mm2} mm² Cu</div><div class="kpi-sub">Iz = ${r.iz_a} A</div></div>
        <div class="kpi-card"><div class="kpi-label">CDT Real</div><div class="kpi-val">${r.dv_porcentaje}%</div><div class="kpi-sub">Límite ${r.cdt_limite}%</div></div>
      </div>
      <div class="alert alert-ok">🛡️ ${r.proteccion_itc_bt_52}</div>
    `;
  };
  $("irve-btn").onclick = run;
  run();
}

function renderFotovoltaica(c) {
  c.innerHTML = `
    <h1 class="page-title">☀️ Ingeniería Solar Fotovoltaica (RD 244/2019)</h1>
    <p class="page-desc">Verificación térmica de strings DC (Voc a temperatura mínima de helada y arranque MPPT en verano).</p>
    <div class="panel">
      <div class="form-grid">
        <label>Potencia Módulo (Wp)<input type="number" id="fv-wp" value="550" /></label>
        <label>Voc STC (V)<input type="number" id="fv-voc" value="49.8" step="0.1" /></label>
        <label>Vmp STC (V)<input type="number" id="fv-vmp" value="41.9" step="0.1" /></label>
        <label>Módulos por String<input type="number" id="fv-nmod" value="12" min="1" /></label>
        <label>Nº Strings<input type="number" id="fv-nstr" value="1" min="1" /></label>
        <label>Tensión Máx Inversor (V)<input type="number" id="fv-vmax" value="600" /></label>
        <label>Longitud DC (m)<input type="number" id="fv-long" value="15" /></label>
        <label>Sección DC (mm²)<select id="fv-sec"><option value="4">4 mm²</option><option value="6" selected>6 mm²</option><option value="10">10 mm²</option></select></label>
      </div>
      <div class="btn-row"><button class="btn btn-primary" id="fv-btn">☀️ Calcular String Fotovoltaico</button></div>
    </div>
    <div id="fv-res"></div>
  `;
  const run = async () => {
    const r = await (await apiPost("/api/calc/fotovoltaica", {
      p_mod_wp: Number($("fv-wp").value),
      voc_stc: Number($("fv-voc").value),
      vmp_stc: Number($("fv-vmp").value),
      mods_por_string: Number($("fv-nmod").value),
      num_strings: Number($("fv-nstr").value),
      inv_vmax: Number($("fv-vmax").value),
      long_dc_m: Number($("fv-long").value),
      sec_dc_mm2: Number($("fv-sec").value),
    })).json();
    $("fv-res").innerHTML = `
      <div class="kpi-grid">
        <div class="kpi-card"><div class="kpi-label">Potencia Pico</div><div class="kpi-val">${r.potencia_pico_kwp} kWp</div><div class="kpi-sub">${r.total_modulos} módulos</div></div>
        <div class="kpi-card"><div class="kpi-label">Voc Máx (-5ºC)</div><div class="kpi-val">${r.voc_string_max_v} V</div><div class="kpi-sub">${r.ok_voc_inversor ? "✅ Seguro" : "🚨 Supera Vmax"}</div></div>
        <div class="kpi-card"><div class="kpi-label">Vmp Mín (70ºC)</div><div class="kpi-val">${r.vmp_string_min_v} V</div><div class="kpi-sub">${r.ok_mppt_min ? "✅ Arranca MPPT" : "⚠️ Bajo MPPT"}</div></div>
        <div class="kpi-card"><div class="kpi-label">CDT Cable DC</div><div class="kpi-val">${r.cdt_dc_pct}%</div><div class="kpi-sub">${r.cdt_dc_v} V</div></div>
      </div>
    `;
  };
  $("fv-btn").onclick = run;
  run();
}

function renderMtdAnexo4(c) {
  c.innerHTML = `
    <h1 class="page-title">🏛️ Validación Anexo IV MTD (DGEAIM Murcia)</h1>
    <p class="page-desc">Verificación por tramos (DI + Circuitos interiores) con límites REBT ITC-BT-19 reales (4.5% alumbrado / 6.5% fuerza).</p>
    <div class="panel">
      <div class="form-grid">
        <label>CDT Derivación Individual (%)<input type="number" id="anx-di" value="0.72" step="0.05" /></label>
      </div>
      <div class="btn-row"><button class="btn btn-primary" id="anx-btn">📐 Validar Pack Básico (C1–C5)</button></div>
    </div>
    <div id="anx-res"></div>
  `;
  const run = async () => {
    const r = await (await apiPost("/api/calc/mtd-anexo4", {
      cdt_di: Number($("anx-di").value),
      circuitos: [
        { nombre: "C1 - Alumbrado General", potencia: 2300, longitud: 18, seccion: "2x1.5+TT1.5" },
        { nombre: "C2 - Tomas Uso General", potencia: 3450, longitud: 20, seccion: "2x2.5+TT2.5" },
        { nombre: "C3 - Cocina y Horno", potencia: 5400, longitud: 14, seccion: "2x6.0+TT6.0" },
        { nombre: "C4 - Lavadora / Termo", potencia: 3450, longitud: 15, seccion: "2x4.0+TT4.0" },
        { nombre: "C5 - Baños y Auxiliares", potencia: 3450, longitud: 16, seccion: "2x2.5+TT2.5" },
      ],
    })).json();
    const rows = r.circuitos.map((x) => `
      <tr>
        <td>${x.nombre}</td><td>${x.potencia_w} W</td><td>${x.ib_a} A</td>
        <td>${x.longitud_m} m</td><td>${x.seccion_mm2} mm²</td>
        <td>${x.cdt_parcial}%</td><td>${x.cdt_total}%</td>
        <td>≤ ${x.limite_total}%</td><td>${x.cumple ? "✅ Conforme" : "⚠️ Supera"}</td>
      </tr>
    `).join("");
    $("anx-res").innerHTML = `
      <div class="panel table-wrap">
        <table>
          <thead><tr><th>Circuito</th><th>Potencia</th><th>Ib</th><th>Long.</th><th>Sección</th><th>ΔV Parcial</th><th>ΔV Total</th><th>Límite</th><th>Estado</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
      <div class="alert ${r.todos_cumplen ? "alert-ok" : "alert-warn"}">
        ${r.todos_cumplen ? "✅ TODOS LOS TRAMOS DEL ANEXO IV CUMPLEN CON EL REBT." : "⚠️ Revisa los circuitos marcados."}
      </div>
    `;
  };
  $("anx-btn").onclick = run;
  run();
}

function renderPrecios(c) {
  c.innerHTML = `
    <h1 class="page-title">💰 Catálogo Oficial de Materiales (446 artículos)</h1>
    <p class="page-desc">Búsqueda instantánea sobre base_datos_precio_oficial convertida a JSON serverless.</p>
    <div class="panel">
      <div class="form-grid">
        <label>Buscar por descripción, marca o referencia<input type="text" id="pr-q" placeholder="Ej. magnetotermico, diferencial, cable, efapel..." /></label>
      </div>
    </div>
    <div id="pr-res" class="panel table-wrap">Cargando catálogo...</div>
  `;
  const buscar = async () => {
    const q = encodeURIComponent($("pr-q").value || "");
    const r = await apiGet(`/api/precios?q=${q}`);
    const rows = r.items.map((it) => `
      <tr>
        <td>${it["Código SKU / Ref"] || ""}</td>
        <td>${it["Descripción Exacta del Artículo"] || ""}</td>
        <td>${it["Marca"] || ""}</td>
        <td>${it["Proveedor / Tienda"] || ""}</td>
        <td>${Number(it["Precio S/IVA (€)"] || 0).toFixed(2)} €</td>
        <td>${Number(it["Precio C/IVA (€)"] || 0).toFixed(2)} €</td>
      </tr>
    `).join("");
    $("pr-res").innerHTML = `
      <p class="muted">Mostrando ${r.items.length} de ${r.total} artículos encontrados.</p>
      <table>
        <thead><tr><th>SKU</th><th>Descripción</th><th>Marca</th><th>Proveedor</th><th>S/IVA</th><th>C/IVA</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    `;
  };
  $("pr-q").oninput = buscar;
  buscar();
}

async function renderTablas(c) {
  c.innerHTML = `<h1 class="page-title">📚 Tablas Oficiales REBT</h1><div class="panel">Cargando tablas...</div>`;
  const t = await apiGet("/api/tablas");
  const izRows = Object.entries(t.tablas_iz.cobre_xlpe_tubo || {}).map(([s, iz]) => `<tr><td>${s} mm²</td><td>${iz} A</td><td>${t.tablas_iz.cobre_pvc_tubo?.[s] || "-"} A</td></tr>`).join("");
  c.innerHTML = `
    <h1 class="page-title">📚 Tablas Oficiales REBT (UNE-HD 60364-5-52)</h1>
    <div class="panel table-wrap">
      <h3>Intensidades Admisibles Cobre en Tubo (B1 / B2)</h3>
      <table>
        <thead><tr><th>Sección</th><th>XLPE (90ºC)</th><th>PVC (70ºC)</th></tr></thead>
        <tbody>${izRows}</tbody>
      </table>
    </div>
  `;
}

async function renderRadarBOE(c) {
  c.innerHTML = `
    <h1 class="page-title">📡 Radar Normativo BOE / REBT</h1>
    <p class="page-desc">Vigilancia de disposiciones oficiales en el Boletín Oficial del Estado y normativa técnica vigente.</p>
    <div class="panel">
      <button class="btn btn-primary" id="boe-refresh-btn">🔄 Consultar BOE en vivo</button>
      <div id="boe-live-res" style="margin-top:14px;">Consultando BOE...</div>
    </div>
    <div class="panel table-wrap" id="boe-base-res"></div>
  `;
  const cargar = async () => {
    $("boe-live-res").innerHTML = "Consultando RSS oficial del BOE...";
    try {
      const r = await apiGet("/api/radar-boe");
      if (r.boe_online) {
        const list = r.hallazgos.length
          ? r.hallazgos.map((h) => `<li><a href="${h.enlace}" target="_blank" style="color:var(--accent)">${h.titulo}</a> <span class="muted">(${h.fecha})</span></li>`).join("")
          : "<li>No se han publicado hoy nuevas disposiciones específicas de Baja Tensión en la Sección I del BOE.</li>";
        $("boe-live-res").innerHTML = `
          <div class="alert alert-ok">✅ Conexión en vivo con BOE.es activa (${r.total_revisadas} disposiciones analizadas).</div>
          <ul style="margin-top:10px; padding-left:20px;">${list}</ul>
        `;
      } else {
        $("boe-live-res").innerHTML = `<div class="alert alert-warn">⚠️ No se pudo conectar en este instante con el RSS del BOE (${r.error_boe || "sin respuesta"}). Se muestra la normativa vigente verificada.</div>`;
      }
      const rows = (r.normas_base || []).map((n) => `<tr><td><b>${n.norma}</b></td><td><span class="badge">${n.estado}</span></td><td>${n.ambito}</td></tr>`).join("");
      $("boe-base-res").innerHTML = `
        <h3>Normativa Base Aplicada en los Cálculos</h3>
        <table><thead><tr><th>Norma</th><th>Estado</th><th>Ámbito</th></tr></thead><tbody>${rows}</tbody></table>
      `;
    } catch (err) {
      $("boe-live-res").innerHTML = `<div class="alert alert-error">${err.message}</div>`;
    }
  };
  $("boe-refresh-btn").onclick = cargar;
  cargar();
}

// Eventos globales
document.addEventListener("DOMContentLoaded", () => {
  $("menu-toggle").onclick = () => $("sidebar").classList.toggle("open");
  $("theme-toggle").onclick = toggleTheme;
  $("theme-toggle-mobile").onclick = toggleTheme;
  $("logout-btn").onclick = () => {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    showLogin();
  };
  document.querySelectorAll(".nav-btn").forEach((btn) => {
    btn.onclick = () => renderView(btn.dataset.view);
  });
  $("google-login-btn").onclick = async () => {
    $("login-error").classList.add("hidden");
    try {
      const r = await apiGet("/api/auth/google/url");
      if (r.configured && r.url) {
        window.location.href = r.url;
      } else {
        $("login-error").textContent = "⚙️ Falta configurar GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET en Vercel (Variables de entorno). Mientras tanto puedes entrar con tu usuario y contraseña.";
        $("login-error").classList.remove("hidden");
      }
    } catch (err) {
      $("login-error").textContent = err.message;
      $("login-error").classList.remove("hidden");
    }
  };
  $("login-form").onsubmit = async (e) => {
    e.preventDefault();
    $("login-error").classList.add("hidden");
    try {
      const r = await (await apiPost("/api/login", {
        email: $("login-email").value,
        password: $("login-pass").value,
      })).json();
      localStorage.setItem(TOKEN_KEY, r.token);
      localStorage.setItem(USER_KEY, JSON.stringify(r.user));
      showApp(r.user);
    } catch (err) {
      $("login-error").textContent = err.message;
      $("login-error").classList.remove("hidden");
    }
  };
  initAuth();
});
