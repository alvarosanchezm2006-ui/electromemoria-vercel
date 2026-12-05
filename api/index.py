# -*- coding: utf-8 -*-
"""
Backend Serverless para Vercel (Python BaseHTTPRequestHandler).
Sin dependencias de Streamlit. Reutiliza rebt_tablas.py oficial.
"""

import json
import math
import os
import re
import io
import hashlib
import hmac
import time
import urllib.request
import urllib.parse
import urllib.error
import xml.etree.ElementTree as ET
from http.server import BaseHTTPRequestHandler
from urllib.parse import urlparse, parse_qs

import sys
_API_DIR = os.path.dirname(os.path.abspath(__file__))
_ROOT_DIR = os.path.dirname(_API_DIR)
if _API_DIR not in sys.path:
    sys.path.insert(0, _API_DIR)

import rebt_tablas as rebt

_SECRET = os.environ.get("APP_AUTH_SECRET", "electromemoria-marin-rebt30-2026")
_ALLOWED_EMAIL = os.environ.get("ALLOWED_GOOGLE_EMAIL", "alvarosanchezm2006@gmail.com").strip().lower()
_PRECIOS_CACHE = None


def _cargar_precios():
    global _PRECIOS_CACHE
    if _PRECIOS_CACHE is not None:
        return _PRECIOS_CACHE
    for p in (os.path.join(_API_DIR, "precios.json"), os.path.join(_ROOT_DIR, "data", "precios.json")):
        if os.path.exists(p):
            with open(p, "r", encoding="utf-8") as f:
                _PRECIOS_CACHE = json.load(f)
            return _PRECIOS_CACHE
    _PRECIOS_CACHE = []
    return _PRECIOS_CACHE


def _firmar_token(email: str) -> str:
    exp = int(time.time()) + 86400 * 7
    payload = f"{email}|{exp}"
    sig = hmac.new(_SECRET.encode("utf-8"), payload.encode("utf-8"), hashlib.sha256).hexdigest()[:24]
    return f"{payload}|{sig}"


def _verificar_token(token: str):
    if not token or token.count("|") != 2:
        return None
    email, exp_s, sig = token.split("|")
    try:
        if int(exp_s) < int(time.time()):
            return None
    except ValueError:
        return None
    expected = hmac.new(_SECRET.encode("utf-8"), f"{email}|{exp_s}".encode("utf-8"), hashlib.sha256).hexdigest()[:24]
    if hmac.compare_digest(sig, expected):
        return email
    return None


def calc_rapido(data: dict) -> dict:
    sistema = data.get("sistema", "Monofásico (230V)")
    es_tri = "Trifásico" in sistema or "400" in sistema
    v_nom = 400.0 if es_tri else 230.0
    cos_phi = max(0.5, min(1.0, float(data.get("cos_phi", 0.9))))
    longitud = max(0.0, float(data.get("longitud", 18.0)))
    material = data.get("material", "cobre")
    aislamiento = data.get("aislamiento", "XLPE / EPR (90ºC)")
    metodo = data.get("metodo", "B1 (Bajo tubo empotrado)")
    cdt_lim = max(0.1, float(data.get("cdt_lim", 3.0)))
    icc_orig = max(0.1, float(data.get("icc_orig_ka", 10.0)))

    modo = data.get("modo", "potencia")
    if modo == "intensidad":
        ib = max(0.0, float(data.get("intensidad_a", 16.0)))
        potencia = ib * v_nom * cos_phi * (math.sqrt(3) if es_tri else 1.0)
    else:
        potencia = max(0.0, float(data.get("potencia_w", 2300.0)))
        ib = rebt.calcular_intensidad_diseno(potencia, v_nom, cos_phi, es_tri)

    gamma = rebt.obtener_gamma(material, aislamiento)
    s_cdt = rebt.calcular_seccion_por_cdt(potencia, longitud, gamma, cdt_lim, v_nom, es_tri)
    tabla_iz = rebt.obtener_tabla_iz(material, aislamiento, metodo)
    min_reg = 1.5 if "cobre" in material.lower() else 10.0

    s_cal = min_reg
    for sec, iz in sorted(tabla_iz.items()):
        if iz >= ib and sec >= min_reg:
            s_cal = sec
            break

    s_opt = rebt.seleccionar_seccion_optima(max(s_cdt, s_cal, min_reg), material=material, s_minima=min_reg)
    iz_opt = tabla_iz.get(s_opt, 0.0)
    dv_v = rebt.calcular_caida_tension_v(potencia, longitud, gamma, s_opt, v_nom, es_tri)
    dv_pct = rebt.calcular_caida_tension_pct(dv_v, v_nom)

    rho = 1.0 / gamma if gamma > 0 else 0.0227
    r_cable = (rho * longitud / s_opt) * (1.0 if es_tri else 2.0) if s_opt > 0 else 0.0
    z_orig = v_nom / (icc_orig * 1000.0)
    z_tot = z_orig + r_cable
    icc_fin_a = (v_nom / z_tot) if z_tot > 0 else 0.0

    pia = rebt.seleccionar_proteccion(ib, tipo="general")
    salta_mag = icc_fin_a >= (pia * 10.0)

    return {
        "potencia_w": round(potencia, 1),
        "tension_v": v_nom,
        "es_trifasico": es_tri,
        "ib_a": round(ib, 2),
        "gamma": gamma,
        "s_cdt_mm2": round(s_cdt, 2),
        "s_cal_mm2": s_cal,
        "s_optima_mm2": s_opt,
        "iz_admisible_a": iz_opt,
        "dv_voltios": round(dv_v, 2),
        "dv_porcentaje": round(dv_pct, 3),
        "cdt_limite": cdt_lim,
        "cumple_cdt": dv_pct <= cdt_lim,
        "cumple_iz": iz_opt >= ib,
        "pia_a": pia,
        "icc_fin_a": round(icc_fin_a, 1),
        "icc_fin_ka": round(icc_fin_a / 1000.0, 2),
        "disparo_magnetico_ok": salta_mag,
    }


def calc_prevision(data: dict) -> dict:
    viviendas = data.get("viviendas", [])
    locales = data.get("locales", [])
    servicios = data.get("servicios", [])
    garaje = data.get("garaje", {})

    tabla_k = {
        1: 1.0, 2: 2.0, 3: 3.0, 4: 3.8, 5: 4.6, 6: 5.4, 7: 6.2, 8: 7.0, 9: 7.8, 10: 8.5,
        11: 9.1, 12: 9.8, 13: 10.5, 14: 11.2, 15: 11.9, 16: 12.6, 17: 13.3, 18: 14.0, 19: 14.7, 20: 15.4
    }
    diurnas_qty = sum(int(v.get("qty", 0)) for v in viviendas if not v.get("nocturna", False))
    n_calc = max(diurnas_qty, 1)
    k_val = tabla_k.get(n_calc, 15.4 if n_calc <= 20 else round(15.4 + (n_calc - 20) * 0.5, 2))

    p_viv = 0.0
    for v in viviendas:
        qty = int(v.get("qty", 0))
        pot = float(v.get("pot", 5750))
        if v.get("nocturna", False):
            p_viv += qty * pot
        elif diurnas_qty > 0:
            p_viv += round(qty * pot * (k_val / diurnas_qty))

    p_loc = sum(max(float(l.get("superficie", 0)) * 100.0, 3450.0) * int(l.get("qty", 1)) for l in locales)

    p_serv = 0.0
    for s in servicios:
        p_serv += float(s.get("potencia", 0)) * int(s.get("qty", 1)) * float(s.get("factor", 1.0))

    sup_gar = float(garaje.get("sup", 0.0))
    p_gar_vent = max(sup_gar * 20.0, 3450.0 if sup_gar > 0 else 0.0)
    factor_irve = 0.05 if garaje.get("spl", False) else 0.10
    p_gar_irve = int(garaje.get("plazas_irve", 0)) * factor_irve * 3680.0
    p_gar = p_gar_vent + p_gar_irve

    pt = p_viv + p_loc + p_serv + p_gar
    ib_400 = rebt.calcular_intensidad_diseno(pt, 400.0, 0.9, True)
    return {
        "p1_viviendas_w": round(p_viv, 2),
        "p2_locales_w": round(p_loc, 2),
        "p3_servicios_w": round(p_serv, 2),
        "p4_garajes_w": round(p_gar, 2),
        "pt_total_w": round(pt, 2),
        "pt_total_kw": round(pt / 1000.0, 2),
        "coef_simultaneidad_k": k_val,
        "ib_400v_a": round(ib_400, 2),
    }


def calc_lga(data: dict) -> dict:
    pot = max(0.0, float(data.get("potencia_w", 50000.0)))
    long_m = max(0.0, float(data.get("longitud", 15.0)))
    mat = data.get("material", "cobre")
    aisl = data.get("aislamiento", "XLPE / EPR (90ºC)")
    metodo = data.get("metodo", "D (Cables enterrados bajo tubo)")
    cdt_lim = float(data.get("cdt_lim", 0.5))

    gamma = rebt.obtener_gamma(mat, aisl)
    ib = rebt.calcular_intensidad_diseno(pot, 400.0, 0.9, True)
    s_cdt = rebt.calcular_seccion_por_cdt(pot, long_m, gamma, cdt_lim, 400.0, True)
    min_reg = 16.0 if "alum" in mat.lower() else 10.0
    tabla_iz = rebt.obtener_tabla_iz(mat, aisl, metodo)
    in_prot = rebt.seleccionar_proteccion(ib, tipo="general")

    s_opt = rebt.seleccionar_seccion_optima(max(s_cdt, min_reg), material=mat, s_minima=min_reg)
    secs = rebt.obtener_secciones_disponibles(mat)
    while True:
        iz_a = tabla_iz.get(s_opt, 230.0)
        if in_prot <= 0.91 * iz_a and iz_a >= ib:
            break
        idx = secs.index(s_opt) if s_opt in secs else 0
        if idx < len(secs) - 1:
            s_opt = secs[idx + 1]
        else:
            break

    dv_v = rebt.calcular_caida_tension_v(pot, long_m, gamma, s_opt, 400.0, True)
    dv_pct = rebt.calcular_caida_tension_pct(dv_v, 400.0)
    return {
        "potencia_w": pot,
        "ib_a": round(ib, 2),
        "in_fusible_a": in_prot,
        "s_cdt_mm2": round(s_cdt, 2),
        "s_optima_mm2": s_opt,
        "iz_a": tabla_iz.get(s_opt, 0.0),
        "dv_voltios": round(dv_v, 2),
        "dv_porcentaje": round(dv_pct, 3),
        "cdt_limite": cdt_lim,
        "cumple": dv_pct <= cdt_lim and tabla_iz.get(s_opt, 0.0) >= ib,
    }


def calc_di(data: dict) -> dict:
    pot = max(0.0, float(data.get("potencia_w", 9200.0)))
    long_m = max(0.0, float(data.get("longitud", 20.0)))
    es_tri = "Trifásico" in data.get("sistema", "Monofásico (230V)") or "400" in data.get("sistema", "")
    v_nom = 400.0 if es_tri else 230.0
    mat = data.get("material", "cobre")
    aisl = data.get("aislamiento", "XLPE / EPR (90ºC)")
    metodo = data.get("metodo", "B1 (Bajo tubo empotrado)")
    cdt_lim = float(data.get("cdt_lim", 1.0))

    gamma = rebt.obtener_gamma(mat, aisl)
    ib = rebt.calcular_intensidad_diseno(pot, v_nom, 1.0, es_tri)
    s_cdt = rebt.calcular_seccion_por_cdt(pot, long_m, gamma, cdt_lim, v_nom, es_tri)
    min_reg = 10.0 if "alum" in mat.lower() else 6.0
    tabla_iz = rebt.obtener_tabla_iz(mat, aisl, metodo)

    s_cal = min_reg
    for sec, iz in sorted(tabla_iz.items()):
        if iz >= ib and sec >= min_reg:
            s_cal = sec
            break

    s_opt = rebt.seleccionar_seccion_optima(max(s_cdt, s_cal, min_reg), material=mat, s_minima=min_reg)
    dv_v = rebt.calcular_caida_tension_v(pot, long_m, gamma, s_opt, v_nom, es_tri)
    dv_pct = rebt.calcular_caida_tension_pct(dv_v, v_nom)
    iga = rebt.seleccionar_proteccion(ib, tipo="general")

    return {
        "potencia_w": pot,
        "tension_v": v_nom,
        "ib_a": round(ib, 2),
        "iga_a": iga,
        "s_cdt_mm2": round(s_cdt, 2),
        "s_optima_mm2": s_opt,
        "iz_a": tabla_iz.get(s_opt, 0.0),
        "dv_voltios": round(dv_v, 2),
        "dv_porcentaje": round(dv_pct, 3),
        "cdt_limite": cdt_lim,
        "cumple": dv_pct <= cdt_lim and tabla_iz.get(s_opt, 0.0) >= ib,
    }


def calc_irve(data: dict) -> dict:
    esquema = data.get("esquema", "Esquema 2")
    cdt_lim = 5.0 if "2" in esquema else 1.0
    pot = max(0.0, float(data.get("potencia_w", 7360.0)))
    long_m = max(0.0, float(data.get("longitud", 25.0)))
    es_tri = "Trifásico" in data.get("sistema", "Monofásico (230V)") or pot > 7360
    v_nom = 400.0 if es_tri else 230.0
    aisl = data.get("aislamiento", "XLPE / EPR (90ºC)")
    metodo = data.get("metodo", "B2 (Bajo tubo en superficie)")

    gamma = rebt.obtener_gamma("cobre", aisl)
    ib = rebt.calcular_intensidad_diseno(pot, v_nom, 1.0, es_tri)
    s_cdt = rebt.calcular_seccion_por_cdt(pot, long_m, gamma, cdt_lim, v_nom, es_tri)
    tabla_iz = rebt.obtener_tabla_iz("cobre", aisl, metodo)

    s_cal = 2.5
    for sec, iz in sorted(tabla_iz.items()):
        if iz >= ib and sec >= 2.5:
            s_cal = sec
            break

    s_opt = rebt.seleccionar_seccion_optima(max(s_cdt, s_cal, 2.5), material="cobre", s_minima=2.5)
    dv_v = rebt.calcular_caida_tension_v(pot, long_m, gamma, s_opt, v_nom, es_tri)
    dv_pct = rebt.calcular_caida_tension_pct(dv_v, v_nom)
    pia = rebt.seleccionar_proteccion(ib, tipo="pia")

    return {
        "esquema": esquema,
        "potencia_w": pot,
        "tension_v": v_nom,
        "ib_a": round(ib, 2),
        "pia_a": pia,
        "s_cdt_mm2": round(s_cdt, 2),
        "s_optima_mm2": s_opt,
        "iz_a": tabla_iz.get(s_opt, 0.0),
        "dv_porcentaje": round(dv_pct, 3),
        "cdt_limite": cdt_lim,
        "cumple": dv_pct <= cdt_lim,
        "proteccion_itc_bt_52": "Diferencial 30mA Tipo A (o Tipo B si CC>6mA) + Sobretensiones Temporales y Transitorias"
    }


def calc_fotovoltaica(data: dict) -> dict:
    p_mod_wp = float(data.get("p_mod_wp", 550.0))
    voc_stc = float(data.get("voc_stc", 49.8))
    vmp_stc = float(data.get("vmp_stc", 41.9))
    imp_stc = float(data.get("imp_stc", 13.13))
    beta_voc = float(data.get("beta_voc_pct", -0.26))
    beta_vmp = float(data.get("beta_vmp_pct", -0.34))
    n_mod_str = int(data.get("mods_por_string", 12))
    n_strings = int(data.get("num_strings", 1))
    t_min = float(data.get("t_min_c", -5.0))
    t_cel_max = float(data.get("t_cel_max_c", 70.0))
    inv_vmax = float(data.get("inv_vmax", 600.0))
    inv_mppt_min = float(data.get("inv_mppt_min", 120.0))
    long_dc = float(data.get("long_dc_m", 15.0))
    sec_dc = float(data.get("sec_dc_mm2", 6.0))

    voc_cold = voc_stc * (1.0 + (beta_voc / 100.0) * (t_min - 25.0))
    voc_str_max = voc_cold * n_mod_str
    vmp_hot = vmp_stc * (1.0 + (beta_vmp / 100.0) * (t_cel_max - 25.0))
    vmp_str_min = vmp_hot * n_mod_str

    p_pico_kw = (p_mod_wp * n_mod_str * n_strings) / 1000.0
    v_dc_nom = vmp_stc * n_mod_str
    # CDT DC: dV = (2 * L * I) / (gamma * S), gamma Cu = 56
    dv_dc_v = (2.0 * long_dc * imp_stc) / (56.0 * max(1.5, sec_dc))
    dv_dc_pct = (dv_dc_v / v_dc_nom * 100.0) if v_dc_nom > 0 else 0.0

    return {
        "total_modulos": n_mod_str * n_strings,
        "potencia_pico_kwp": round(p_pico_kw, 2),
        "voc_string_max_v": round(voc_str_max, 1),
        "vmp_string_min_v": round(vmp_str_min, 1),
        "ok_voc_inversor": voc_str_max <= inv_vmax,
        "ok_mppt_min": vmp_str_min >= inv_mppt_min,
        "cdt_dc_v": round(dv_dc_v, 2),
        "cdt_dc_pct": round(dv_dc_pct, 2),
        "ok_cdt_dc": dv_dc_pct <= 1.5,
    }


def calc_mtd_anexo4(data: dict) -> dict:
    cdt_di = float(data.get("cdt_di", 0.72))
    circuitos = data.get("circuitos", [])
    resultados = []
    todos_ok = cdt_di <= 1.50
    for idx, c in enumerate(circuitos):
        p_w = float(c.get("potencia", 2300))
        l_m = float(c.get("longitud", 15))
        sec_raw = str(c.get("seccion", "2.5"))
        m_sec = re.search(r'(?:x|\*)\s*(\d+(?:\.\d+)?)', sec_raw, re.IGNORECASE) or re.search(r'(\d+(?:\.\d+)?)', sec_raw)
        sec_val = float(m_sec.group(1)) if m_sec else 2.5
        nom = str(c.get("nombre", f"C{idx+1}"))
        es_tri = "4x" in sec_raw or "3P" in nom or "trifásic" in nom.lower()
        ib = p_w / (1.73205 * 400.0) if es_tri else p_w / 230.0
        es_alum = any(w in nom.lower() for w in ("alumbrado", "iluminación", "luz"))
        lim_int = 3.0 if es_alum else 5.0
        lim_tot = 1.50 + lim_int
        k_c = 1.0 if es_tri else 2.0
        v_c = 400.0 if es_tri else 230.0
        cdt_cp = round((k_c * p_w * l_m * 100.0) / (44.0 * sec_val * (v_c ** 2)), 2)
        cdt_tot = round(cdt_di + cdt_cp, 2)
        ok = (cdt_cp <= lim_int) and (cdt_tot <= lim_tot)
        if not ok:
            todos_ok = False
        resultados.append({
            "nombre": nom,
            "potencia_w": p_w,
            "ib_a": round(ib, 1),
            "longitud_m": l_m,
            "seccion_mm2": sec_val,
            "cdt_parcial": cdt_cp,
            "cdt_total": cdt_tot,
            "limite_total": lim_tot,
            "cumple": ok,
        })
    return {"cdt_di": cdt_di, "todos_cumplen": todos_ok, "circuitos": resultados}


def generar_pdf_calculo(data: dict) -> bytes:
    from reportlab.lib.pagesizes import A4
    from reportlab.pdfgen import canvas
    from reportlab.lib import colors

    res = calc_rapido(data)
    bio = io.BytesIO()
    c = canvas.Canvas(bio, pagesize=A4)
    w, h = A4

    c.setFillColor(colors.HexColor("#0f172a"))
    c.rect(0, h - 80, w, 80, fill=1, stroke=0)
    c.setFillColor(colors.HexColor("#38bdf8"))
    c.setFont("Helvetica-Bold", 18)
    c.drawString(40, h - 42, "ELECTROMEMORIA MARIN - REBT PRO")
    c.setFillColor(colors.white)
    c.setFont("Helvetica", 10)
    c.drawString(40, h - 62, "Informe Tecnico de Calculo Electrico (RD 842/2002 - ITC-BT-19)")

    y = h - 120
    c.setFillColor(colors.black)
    c.setFont("Helvetica-Bold", 12)
    c.drawString(40, y, f"Proyecto / Referencia: {data.get('titulo', 'Calculo Rapido de Linea')}")
    y -= 28

    filas = [
        ("Sistema / Tension nominal", f"{data.get('sistema', 'Monofasico (230V)')}"),
        ("Potencia de calculo", f"{res['potencia_w']} W"),
        ("Intensidad de diseno (Ib)", f"{res['ib_a']} A"),
        ("Conductividad (gamma)", f"{res['gamma']} m/(Ohm*mm2)"),
        ("Seccion minima por CDT", f"{res['s_cdt_mm2']} mm2"),
        ("Seccion optima adoptada", f"{res['s_optima_mm2']} mm2 (Iz = {res['iz_admisible_a']} A)"),
        ("Caida de tension real", f"{res['dv_porcentaje']}% ({res['dv_voltios']} V) - Limite {res['cdt_limite']}%"),
        ("Proteccion magnetotermica", f"PIA {res['pia_a']} A Curva C"),
        ("Icc en extremo de linea", f"{res['icc_fin_a']} A ({res['icc_fin_ka']} kA)"),
        ("Dictamen REBT", "CONFORME" if (res['cumple_cdt'] and res['cumple_iz']) else "REVISAR SECCION"),
    ]
    c.setFont("Helvetica", 10)
    for k, v in filas:
        c.setFont("Helvetica-Bold", 10)
        c.drawString(45, y, f"{k}:")
        c.setFont("Helvetica", 10)
        c.drawString(230, y, str(v))
        y -= 20

    c.showPage()
    c.save()
    return bio.getvalue()


class handler(BaseHTTPRequestHandler):
    def _send_json(self, code: int, payload: dict):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        self.end_headers()

    def _resolve_path(self):
        parsed = urlparse(self.path)
        qs = parse_qs(parsed.query)
        if "__path" in qs and qs["__path"]:
            return qs["__path"][0], qs
        return parsed.path, qs

    def do_GET(self):
        path, qs = self._resolve_path()

        if path == "/api/health":
            return self._send_json(200, {"ok": True, "runtime": "vercel-python", "streamlit": False})

        if path == "/api/tablas":
            return self._send_json(200, {
                "conductividades": {f"{k[0]}_{k[1]}": v for k, v in rebt.CONDUCTIVIDADES.items()},
                "secciones_cobre": rebt.SECCIONES_COMERCIALES,
                "secciones_aluminio": rebt.SECCIONES_ALUMINIO,
                "calibres_pia": rebt.CALIBRES_PIAS,
                "calibres_generales": rebt.CALIBRES_INTERRUPTORES_GENERALES,
                "tablas_iz": {f"{k[0]}_{k[1]}_{k[2]}": v for k, v in rebt.TABLAS_IZ.items()},
            })

        if path == "/api/radar-boe":
            keywords = ("baja tensión", "rebt", "electrotécnic", "eléctric", "autoconsumo", "fotovoltaic", "recarga", "vehículo eléctrico", "irve", "industria", "instalador")
            hallazgos = []
            boe_online = False
            boe_error = ""
            total_boe = 0
            try:
                req = urllib.request.Request("https://www.boe.es/rss/boe.php?s=1", headers={"User-Agent": "ElectroMemoria-Radar/1.0"})
                with urllib.request.urlopen(req, timeout=6) as r:
                    xml_data = r.read()
                root = ET.fromstring(xml_data)
                items = root.findall(".//item")
                total_boe = len(items)
                boe_online = True
                for it in items:
                    tit = (it.findtext("title") or "").strip()
                    lnk = (it.findtext("link") or "").strip()
                    pub = (it.findtext("pubDate") or "").strip()
                    if any(k in tit.lower() for k in keywords):
                        hallazgos.append({"titulo": tit, "enlace": lnk, "fecha": pub})
            except Exception as ex:
                boe_error = str(ex)

            normas_base = [
                {"norma": "RD 842/2002 (REBT)", "estado": "Vigente", "ambito": "Reglamento Electrotécnico para Baja Tensión e ITC-BT-01 a 52"},
                {"norma": "RD 244/2019", "estado": "Vigente", "ambito": "Condiciones administrativas, técnicas y económicas del autoconsumo eléctrico"},
                {"norma": "ITC-BT-52 (RD 1053/2014)", "estado": "Vigente", "ambito": "Infraestructura para la recarga de vehículos eléctricos (IRVE)"},
                {"norma": "RD 346/2011 (ICT-2)", "estado": "Vigente", "ambito": "Infraestructuras Comunes de Telecomunicaciones en edificios"},
                {"norma": "DGEAIM Murcia (MTD 30)", "estado": "Vigente", "ambito": "Criterios autonómicos de tramitación y anexos oficiales en Región de Murcia"},
            ]
            return self._send_json(200, {
                "boe_online": boe_online,
                "total_revisadas": total_boe,
                "hallazgos": hallazgos[:25],
                "error_boe": boe_error,
                "normas_base": normas_base,
            })

        if path == "/api/precios":
            q = (qs.get("q", [""])[0]).strip().lower()
            items = _cargar_precios()
            if q:
                items = [
                    it for it in items
                    if any(q in str(val).lower() for val in it.values())
                ]
            return self._send_json(200, {"total": len(items), "items": items[:120]})

        if path == "/api/auth/verify":
            auth_h = self.headers.get("Authorization", "")
            tok = auth_h.replace("Bearer ", "").strip()
            email = _verificar_token(tok)
            if email and email.lower() == _ALLOWED_EMAIL:
                return self._send_json(200, {"authenticated": True, "email": email})
            return self._send_json(401, {"authenticated": False})

        if path == "/api/auth/google/url":
            cid = os.environ.get("GOOGLE_CLIENT_ID", "").strip()
            csec = os.environ.get("GOOGLE_CLIENT_SECRET", "").strip()
            if not cid or not csec:
                return self._send_json(200, {
                    "configured": False,
                    "redirect_uri": "https://electromemoria-vercel.vercel.app/api/auth/google/callback"
                })
            host = self.headers.get("Host", "electromemoria-vercel.vercel.app")
            proto = "http" if ("127.0.0.1" in host or "localhost" in host) else "https"
            redir = os.environ.get("GOOGLE_REDIRECT_URI", f"{proto}://{host}/api/auth/google/callback").strip()
            params = urllib.parse.urlencode({
                "client_id": cid,
                "redirect_uri": redir,
                "response_type": "code",
                "scope": "openid email profile",
                "prompt": "select_account",
            })
            return self._send_json(200, {
                "configured": True,
                "url": f"https://accounts.google.com/o/oauth2/v2/auth?{params}"
            })

        if path == "/api/auth/google/callback":
            code = (qs.get("code", [""])[0]).strip()
            cid = os.environ.get("GOOGLE_CLIENT_ID", "").strip()
            csec = os.environ.get("GOOGLE_CLIENT_SECRET", "").strip()
            host = self.headers.get("Host", "electromemoria-vercel.vercel.app")
            proto = "http" if ("127.0.0.1" in host or "localhost" in host) else "https"
            redir = os.environ.get("GOOGLE_REDIRECT_URI", f"{proto}://{host}/api/auth/google/callback").strip()

            def _redir(loc: str):
                self.send_response(302)
                self.send_header("Location", loc)
                self.end_headers()

            if not code or not cid or not csec:
                return _redir("/?auth_error=config")
            try:
                t_data = urllib.parse.urlencode({
                    "code": code,
                    "client_id": cid,
                    "client_secret": csec,
                    "redirect_uri": redir,
                    "grant_type": "authorization_code",
                }).encode("utf-8")
                t_req = urllib.request.Request("https://oauth2.googleapis.com/token", data=t_data, headers={"Content-Type": "application/x-www-form-urlencoded"})
                with urllib.request.urlopen(t_req, timeout=10) as resp:
                    access_token = json.loads(resp.read().decode("utf-8")).get("access_token")
                if not access_token:
                    return _redir("/?auth_error=token")

                u_req = urllib.request.Request("https://www.googleapis.com/oauth2/v2/userinfo", headers={"Authorization": f"Bearer {access_token}"})
                with urllib.request.urlopen(u_req, timeout=10) as resp:
                    u_info = json.loads(resp.read().decode("utf-8"))
                g_email = (u_info.get("email") or "").strip().lower()
                g_name = (u_info.get("name") or "Álvaro Marín").strip()
                if g_email != _ALLOWED_EMAIL:
                    return _redir("/?auth_error=unauthorized")

                tok = _firmar_token(g_email)
                q_ok = urllib.parse.urlencode({"gtoken": tok, "gemail": g_email, "gname": g_name})
                return _redir(f"/?{q_ok}")
            except Exception:
                return _redir("/?auth_error=failed")

        return self._send_json(404, {"error": f"Ruta no encontrada: {path}"})

    def do_POST(self):
        path, _ = self._resolve_path()
        length = int(self.headers.get("Content-Length", "0") or 0)
        raw = self.rfile.read(length) if length > 0 else b"{}"
        try:
            data = json.loads(raw.decode("utf-8"))
        except Exception:
            return self._send_json(400, {"error": "JSON invalido"})

        if path == "/api/login":
            email = (data.get("email") or "").strip().lower()
            pwd = (data.get("password") or "").strip()
            valid_users = {
                _ALLOWED_EMAIL: os.environ.get("APP_ADMIN_PASSWORD", "Marin2026"),
                "alvaro": os.environ.get("APP_ADMIN_PASSWORD", "Marin2026"),
            }
            if email in valid_users and pwd == valid_users[email]:
                real_email = _ALLOWED_EMAIL
                return self._send_json(200, {
                    "ok": True,
                    "token": _firmar_token(real_email),
                    "user": {
                        "email": real_email,
                        "nombre": "Álvaro Marín",
                        "licencia": "REBT-30/15892",
                        "empresa": "ELECTROMEMORIA MARÍN S.L."
                    }
                })
            return self._send_json(401, {"ok": False, "error": "Acceso restringido únicamente a la cuenta autorizada."})

        try:
            if path == "/api/calc/rapido":
                return self._send_json(200, calc_rapido(data))
            if path == "/api/calc/prevision":
                return self._send_json(200, calc_prevision(data))
            if path == "/api/calc/lga":
                return self._send_json(200, calc_lga(data))
            if path == "/api/calc/di":
                return self._send_json(200, calc_di(data))
            if path == "/api/calc/irve":
                return self._send_json(200, calc_irve(data))
            if path == "/api/calc/fotovoltaica":
                return self._send_json(200, calc_fotovoltaica(data))
            if path == "/api/calc/mtd-anexo4":
                return self._send_json(200, calc_mtd_anexo4(data))
            if path == "/api/pdf/rapido":
                pdf_bytes = generar_pdf_calculo(data)
                self.send_response(200)
                self.send_header("Content-Type", "application/pdf")
                self.send_header("Content-Disposition", 'attachment; filename="Informe_REBT_ElectroMemoria.pdf"')
                self.send_header("Access-Control-Allow-Origin", "*")
                self.send_header("Content-Length", str(len(pdf_bytes)))
                self.end_headers()
                self.wfile.write(pdf_bytes)
                return
        except Exception as ex:
            return self._send_json(500, {"error": f"Error en calculo: {ex}"})

        return self._send_json(404, {"error": f"Endpoint POST no encontrado: {path}"})
