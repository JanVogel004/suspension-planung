import datetime
import json
import os
import re
import urllib.error
import urllib.parse
import urllib.request

PROJECT_ID = 94  # ct9

TYPE_FEATURE = "/api/v3/types/4"
TYPE_MECH_PART = "/api/v3/types/13"
TYPE_ORDER_PART = "/api/v3/types/14"

STATUS_NOT_STARTED = "/api/v3/statuses/1"
STATUS_IN_PROGRESS = "/api/v3/statuses/7"
STATUS_REJECTED = "/api/v3/statuses/14"
STATUS_CAD_STARTED = "/api/v3/statuses/33"
STATUS_DRAWING_STARTED = "/api/v3/statuses/36"
STATUS_DRAWING_REVIEW = "/api/v3/statuses/37"
STATUS_DRAWING_FINISHED = "/api/v3/statuses/39"
STATUS_IN_CONTACT_MFG = "/api/v3/statuses/40"
STATUS_ORDERED = "/api/v3/statuses/22"
STATUS_MANUFACTURING = "/api/v3/statuses/41"
STATUS_RECEIVED = "/api/v3/statuses/42"
STATUS_ASSEMBLED = "/api/v3/statuses/23"
STATUS_IN_CAR = "/api/v3/statuses/24"

STATUS_SETTING_REQ = "/api/v3/statuses/43"
STATUS_OPTION_REVIEW = "/api/v3/statuses/45"
STATUS_OPTION_ACCEPTED = "/api/v3/statuses/46"
STATUS_FOUND_SUPPLIER = "/api/v3/statuses/48"

PRIO_LOW = "/api/v3/priorities/7"
PRIO_NORMAL = "/api/v3/priorities/8"
PRIO_HIGH = "/api/v3/priorities/9"

CF_DEPT_SUSPENSION = [{"href": "/api/v3/custom_field_items/21"}]

USER_JAN = "/api/v3/users/70"
USER_GABRIEL = "/api/v3/users/71"
USER_LORENA = "/api/v3/users/93"
USER_HANNES = "/api/v3/users/46"
USER_MATS = "/api/v3/users/18"
USER_BOB = "/api/v3/users/48"
USER_RAPHI = "/api/v3/users/40"
GROUP_ALUMNI = "/api/v3/groups/13"

SINGLE_TOKEN_MAP = {
    "jan": USER_JAN,
    "gabriel": USER_GABRIEL,
    "lorena": USER_LORENA,
    "hannes": USER_HANNES,
    "mats": USER_MATS,
    "bob": USER_BOB,
    "raphi": USER_RAPHI,
    "raphael": USER_RAPHI,
    "alumni": GROUP_ALUMNI,
    "alumnis": GROUP_ALUMNI,
    "florian": GROUP_ALUMNI,  # Mapped to Alumnis 26/27 per team convention
}

PERSON_MAPPING = {
    "Jan": (USER_JAN, None, None),
    "Gabriel": (USER_GABRIEL, None, None),
    "Gabriel / Jan": (USER_GABRIEL, USER_JAN, None),
    "Jan / Gabriel": (USER_JAN, USER_GABRIEL, None),
    "Gabriel / Raphi": (USER_GABRIEL, USER_RAPHI, None),
    "Lorena": (USER_LORENA, None, None),
    "Hannes": (USER_HANNES, None, None),
    "Mats": (USER_MATS, None, None),
    "Bob": (USER_BOB, None, None),
    "Florian": (GROUP_ALUMNI, None, "Zugewiesen an Alumnis 26/27 (im Suspension-Tool: Florian)"),
    "Florian / Alumni": (GROUP_ALUMNI, None, "Zugewiesen an Alumnis 26/27 (im Suspension-Tool: Florian / Alumni)"),
    "Jan / Alumni": (USER_JAN, GROUP_ALUMNI, None),
    "Alumni": (GROUP_ALUMNI, None, None),
    "Simon": (None, USER_JAN, "Operativ im Suspension-Tool: **Simon** (noch kein OpenProject-Account; Jan Vogel als Accountable hinterlegt)"),
    "Emanuel": (None, USER_JAN, "Operativ im Suspension-Tool: **Emanuel** (noch kein OpenProject-Account; Jan Vogel als Accountable hinterlegt)"),
    "": (None, None, None),
}

ORDER_PART_NAMES = {
    "Bremsdrucksensor",
    "Bremsbeläge",
    "Bremsleitungen",
    "Hauptbremszylinder",
    "Gasdruckfeder",
    "Feder Dämpfer Bestellen",
    "Rodends Front",
    "Rodends Rear",
    "Loadsensor bestellen",
    "Quick Connect Bestellen",
    "Lenkwinkelsensor",
    "Lenkgetriebe",
    "Loadzellen Bremsdruck",
    "Federn",
}

BAUGRUPPEN_ORDER = [
    "Motor",
    "Feder Dämpfer",
    "Unsprung",
    "Brake",
    "Pedals",
    "Rods",
    "Steering",
    "Sonstiges",
]

BG_CROSS_REFS = {
    "Motor": "Schnittstellen & Deadlines: #1028 (*Motorengehäuse*), #1123 (*CT9 Inverter Gen2 Interface*).",
    "Feder Dämpfer": "Schnittstellen & Sensorik: #1139 (*Rocker angle and ride height sensing: requirements and software integration*).",
    "Unsprung": "Schnittstellen & Sensorik: #1142 (*Unsprung / upright IMUs: software integration*), #1027 (*Aero vs. Suspension & Steering Forces*).",
    "Brake": "Schnittstellen & Elektronik/Firmware: #1125 (*BSPD / Brake Pressure Sensor Interface Review*).",
    "Pedals": "Schnittstellen & Elektronik/Firmware: #1124 (*APPS / Pedals Firmware Interface Review*), #1183 (*Pedals PCB*), #1145 (*Pedalbox brake load cell: measurement and software integration*).",
    "Rods": "Schnittstellen & Kräfte/Sensorik: #1027 (*Aero vs. Suspension & Steering Forces*), #1144 (*Pushrod load cell: measurement and software integration*).",
    "Steering": "Schnittstellen & Elektronik/Firmware: #1140 (*Steering angle sensor: software integration*), #1131 (*Steering Firmware Adaptation and Interface Review*), #1188 (*Steering PCB*), #1202 (*EBS Firmware Driverless*).",
    "Sonstiges": "Schnittstellen & Gesamtfahrzeug: #1015 (*Chassis & Suspension Skeleton*), #1011 (*Design Freeze*).",
}

PART_CROSS_REFS = {
    "Motor housing / Cooling": "#1028 (*Motorengehäuse*), #1123 (*CT9 Inverter Gen2 Interface*)",
    "Rocker Front": "#1139 (*Rocker angle and ride height sensing*)",
    "Rocker Rear": "#1139 (*Rocker angle and ride height sensing*)",
    "Bremsdrucksensor": "#1125 (*BSPD / Brake Pressure Sensor Interface Review*)",
    "Gaspedal": "#1124 (*APPS / Pedals Firmware Interface Review*), #1183 (*Pedals PCB*)",
    "Bremspedal": "#1124 (*APPS / Pedals Firmware Interface Review*), #1183 (*Pedals PCB*), #1145 (*Pedalbox brake load cell*)",
    "Loadzellen Bremsdruck": "#1145 (*Pedalbox brake load cell: measurement and software integration*)",
    "Loadsensor bestellen": "#1144 (*Pushrod load cell: measurement and software integration*)",
    "Pushrod Front": "#1144 (*Pushrod load cell: measurement and software integration*)",
    "Pushrod Rear": "#1144 (*Pushrod load cell: measurement and software integration*)",
    "Lenkwinkelsensor": "#1140 (*Steering angle sensor: software integration*), #1131 (*Steering Firmware Adaptation*), #1188 (*Steering PCB*)",
    "Lenkwinkelmounting": "#1140 (*Steering angle sensor: software integration*)",
    "(Driverless Parts)": "#1202 (*EBS Firmware (Driverless, Conditional)*), #1131 (*Steering Firmware Adaptation*)",
    "Suspension Skeleton": "#1015 (*Chassis & Suspension Skeleton*)",
}


def load_openproject_credentials():
    """Load OpenProject base URL and auth header from local user MCP config or environment variables."""
    env_url = os.environ.get("OPENPROJECT_BASE_URL")
    env_token = os.environ.get("OPENPROJECT_API_TOKEN")
    if env_url and env_token:
        return env_url.rstrip("/"), f"Bearer {env_token}"

    mcp_path = os.path.join(os.path.expanduser("~"), ".gemini", "config", "mcp_config.json")
    if not os.path.isfile(mcp_path):
        return None, None

    try:
        cfg = json.load(open(mcp_path, encoding="utf-8"))
        op = cfg.get("mcpServers", {}).get("ctm-openproject", {})
        server_url = op.get("serverUrl") or op.get("url") or ""
        auth = (op.get("headers") or {}).get("Authorization")
        if not server_url or not auth:
            return None, None
        base_url = re.sub(r"/mcp/?$", "", server_url.rstrip("/"))
        return base_url, auth
    except Exception:
        return None, None


def api_request(base_url, method, path, auth, payload=None):
    headers = {"Authorization": auth, "Accept": "application/json"}
    data = None
    if payload is not None:
        headers["Content-Type"] = "application/json"
        data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(base_url + path, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            body = resp.read().decode("utf-8")
            return json.loads(body) if body.strip() else {}
    except urllib.error.HTTPError as e:
        err_body = e.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"HTTP {e.code} on {method} {path}: {err_body}") from e


def resolve_person_mapping(resp_raw):
    s = (resp_raw or "").strip()
    if s in PERSON_MAPPING:
        return PERSON_MAPPING[s]
    parts = [p.strip() for p in re.split(r"[/,&+]", s) if p.strip()]
    mapped = []
    for p in parts:
        href = SINGLE_TOKEN_MAP.get(p.lower())
        if href and href not in mapped:
            mapped.append(href)
    if len(mapped) >= 2:
        return mapped[0], mapped[1], None
    if len(mapped) == 1:
        return mapped[0], None, None
    return None, USER_JAN, f"Operativ im Suspension-Tool: **{s}** (noch nicht in OpenProject zugeordnet)"


def extract_global_dates(bauteile):
    target_date = datetime.date(2027, 4, 1)
    design_freeze = datetime.date(2026, 12, 24)
    for b in bauteile:
        n = b.get("Notizen") or ""
        if "<!--cfg:" in n:
            inside = n.split("<!--cfg:")[1].split("-->")[0]
            p = inside.split("|")
            if len(p) >= 2:
                try:
                    target_date = datetime.date.fromisoformat(p[0])
                    design_freeze = datetime.date.fromisoformat(p[1])
                except ValueError:
                    pass
                break
    return target_date, design_freeze


def parse_iso_or_de_date(val):
    if not val:
        return None
    s = str(val).strip()
    if not s:
        return None
    if "." in s:
        parts = s.split(".")
        if len(parts) == 3:
            s = f"{parts[2]}-{parts[1]}-{parts[0]}"
    return datetime.date.fromisoformat(s)


def calculate_part_dates(row, global_target):
    assembly = int(row.get("Assembly Zeit") or 0)
    montage = int(row.get("Montage Zeit") or 0)
    fertigung = int(row.get("Fertigungsdauer / Lieferzeit") or row.get("Fertigungsdauer") or 0)
    kontrolle = int(row.get("Kontrollzeit & Puffer") or row.get("Kontrolle (Tage)") or 0)

    d_fa = parse_iso_or_de_date(row.get("Fix Abschickdatum"))
    d_fl = parse_iso_or_de_date(row.get("Fix Lieferdatum"))
    if not d_fl:
        m = re.search(r"<!--fixliefer:(.*?)-->", row.get("Notizen") or "")
        if m and m.group(1):
            try:
                d_fl = parse_iso_or_de_date(m.group(1))
            except ValueError:
                pass

    if d_fa and d_fl:
        d_ab = d_fa
        d_ko = d_ab - datetime.timedelta(days=kontrolle)
        d_li = d_fl
        d_ta = d_li + datetime.timedelta(days=assembly + montage)
    elif d_fl:
        d_li = d_fl
        d_ab = d_li - datetime.timedelta(days=fertigung)
        d_ko = d_ab - datetime.timedelta(days=kontrolle)
        d_ta = d_li + datetime.timedelta(days=assembly + montage)
    elif d_fa:
        d_ab = d_fa
        d_li = d_ab + datetime.timedelta(days=fertigung)
        d_ta = d_li + datetime.timedelta(days=assembly + montage)
        d_ko = d_ab - datetime.timedelta(days=kontrolle)
    else:
        d_ta = global_target
        d_li = d_ta - datetime.timedelta(days=assembly + montage)
        d_ab = d_li - datetime.timedelta(days=fertigung)
        d_ko = d_ab - datetime.timedelta(days=kontrolle)

    return {
        "kontrolle": d_ko,
        "abschick": d_ab,
        "liefer": d_li,
        "target": d_ta,
        "assembly_days": assembly,
        "montage_days": montage,
        "fertigung_days": fertigung,
        "kontrolle_days": kontrolle,
        "fix_abschick": d_fa,
        "fix_liefer": d_fl,
    }


def is_order_part_row(name):
    if name in ORDER_PART_NAMES:
        return True
    ln = name.lower()
    return any(kw in ln for kw in ("bestellen", "sensor", "loadzell", "bremsbeläg", "bremsleitung"))


def map_part_status(webapp_status, is_order_part, firma):
    st = (webapp_status or "Nicht begonnen").strip()
    has_ext_mfg = bool(firma and firma not in ("Eigenfertigung",))
    if is_order_part:
        if st == "Nicht begonnen":
            return STATUS_NOT_STARTED
        if st in ("Designing", "Fertigungszeichnung"):
            return STATUS_SETTING_REQ
        if st == "Kontrolle":
            return STATUS_OPTION_REVIEW
        if st == "Zu bestellen":
            return STATUS_FOUND_SUPPLIER if firma else STATUS_OPTION_ACCEPTED
        if st in ("Bestellt", "In Fertigung", "In Lieferung"):
            return STATUS_ORDERED
        if st == "Im Lager":
            return STATUS_RECEIVED
        if st == "Assembled":
            return STATUS_ASSEMBLED
        if st == "Fertig montiert":
            return STATUS_IN_CAR
        return STATUS_NOT_STARTED
    else:
        if st == "Nicht begonnen":
            return STATUS_NOT_STARTED
        if st == "Designing":
            return STATUS_CAD_STARTED
        if st == "Fertigungszeichnung":
            return STATUS_DRAWING_STARTED
        if st == "Kontrolle":
            return STATUS_DRAWING_REVIEW
        if st == "Zu bestellen":
            return STATUS_IN_CONTACT_MFG if has_ext_mfg else STATUS_DRAWING_FINISHED
        if st == "Bestellt":
            return STATUS_ORDERED
        if st in ("In Fertigung", "In Lieferung"):
            return STATUS_MANUFACTURING
        if st == "Im Lager":
            return STATUS_RECEIVED
        if st == "Assembled":
            return STATUS_ASSEMBLED
        if st == "Fertig montiert":
            return STATUS_IN_CAR
        return STATUS_NOT_STARTED


def map_priority(dringlichkeit):
    d = (dringlichkeit or "Mittel").strip()
    if d == "Hoch":
        return PRIO_HIGH
    if d == "Niedrig":
        return PRIO_LOW
    return PRIO_NORMAL


def format_de(d):
    return d.strftime("%d.%m.%Y") if d else "—"


def format_normteile(raw_norm):
    if not raw_norm:
        return ""
    try:
        arr = json.loads(raw_norm)
        if not isinstance(arr, list) or not arr:
            return ""
        items = []
        for it in arr:
            name = (it.get("name") or "").strip()
            cat = (it.get("cat") or "").strip()
            qty = str(it.get("qty") or "").strip()
            if name:
                prefix = f"{qty}× " if qty else ""
                suffix = f" ({cat})" if cat else ""
                items.append(f"- {prefix}{name}{suffix}")
        return "\n".join(items)
    except Exception:
        return ""


def strip_footer(md_text):
    txt = (md_text or "").replace("\r\n", "\n").strip()
    if "\n---\n" in txt:
        return txt.rsplit("\n---\n", 1)[0].strip()
    return txt


def build_part_payload(row, global_target, parent_href):
    name = (row.get("Bauteil-Name") or "Unbenanntes Bauteil").strip()
    bg = (row.get("Baugruppe") or "Sonstiges").strip()
    ubg_raw = (row.get("Unterbaugruppe") or "").strip()
    ubg = ubg_raw if ubg_raw and ubg_raw != "Keine" else None
    webapp_st = (row.get("Status") or "Nicht begonnen").strip()
    firma = (row.get("Fertiger / Firma") or "").strip()
    resp_raw = (row.get("Verantwortlich") or "").strip()
    prio_raw = (row.get("Dringlichkeit") or "Mittel").strip()
    supa_id = (row.get("id") or "").strip()

    is_order = is_order_part_row(name)
    type_href = TYPE_ORDER_PART if is_order else TYPE_MECH_PART
    status_href = map_part_status(webapp_st, is_order, firma)
    prio_href = map_priority(prio_raw)
    dates = calculate_part_dates(row, global_target)
    assignee_href, accountable_href, person_note = resolve_person_mapping(resp_raw)

    raw_notes_field = row.get("Notizen") or ""
    material_val = (row.get("Material") or "").strip()
    if not material_val:
        m_mat = re.search(r"<!--material:(.*?)-->", raw_notes_field)
        if m_mat and m_mat.group(1):
            material_val = m_mat.group(1).strip()

    clean_notes = re.sub(r"<!--(?:cfg|fixliefer|material):[^>]*-->", "", raw_notes_field).strip()
    w1 = (row.get("Weekly Meeting (langtext)") or "").strip()
    w2 = (row.get("Weekly Meeting 2 (langtext)") or "").strip()
    norm_md = format_normteile(row.get("Benötigte Normteile"))

    path_label = f"{bg} → {ubg}" if ubg else bg
    part_kind_label = "Order Part (Kaufteil / Sensorik)" if is_order else "Mech Part (Konstruktion / Fertigung)"

    lines = [
        f"**{name}** — CT9 Suspension ({part_kind_label}).",
        "",
        f"- **Baugruppe:** {path_label}",
        f"- **Status (Suspension Planning Tool):** `{webapp_st}`",
        f"- **Verantwortlich (Suspension Tool):** {resp_raw or '—'}",
        f"- **Fertiger / Lieferant:** {firma or '—'}",
    ]
    if material_val:
        lines.append(f"- **Material:** {material_val}")
    lines.append(f"- **Dringlichkeit:** {prio_raw}")
    if person_note:
        lines.append(f"- **Hinweis Zuweisung:** {person_note}")
    if dates["fix_abschick"]:
        lines.append(f"- **Fixiertes Abschickdatum:** {format_de(dates['fix_abschick'])}")
    if dates["fix_liefer"]:
        lines.append(f"- **Fixiertes Lieferdatum:** {format_de(dates['fix_liefer'])}")

    lines.extend([
        "",
        "### Terminkette & Durchlaufzeiten (Ziel: Rolling Chassis 01.04.2027)",
        "| Meilenstein / Phase | Berechnetes Datum | Hinterlegte Dauer |",
        "| :--- | :--- | :--- |",
        f"| **Kontrolldatum (Start Review/Freigabe)** | {format_de(dates['kontrolle'])} | {dates['kontrolle_days']} Tage Kontrollzeit & Puffer |",
        f"| **Spät. Abschickdatum (Bestellung/Fertigung)** | {format_de(dates['abschick'])} | {dates['fertigung_days']} Tage Fertigungs-/Lieferzeit |",
        f"| **Spät. Lieferdatum (Wareneingang Lager)** | {format_de(dates['liefer'])} | {dates['assembly_days']} Tage Sub-Assembly |",
        f"| **Target Fertig montiert am Fahrzeug** | {format_de(dates['target'])} | {dates['montage_days']} Tage Fahrzeug-Montage |",
    ])

    if clean_notes:
        lines.extend(["", "### Notizen", clean_notes])
    if w1 or w2:
        lines.extend(["", "### Weekly Meeting Notizen"])
        if w1:
            lines.append(w1)
        if w2:
            lines.append(w2)
    if norm_md:
        lines.extend(["", "### Benötigte Normteile", norm_md])
    if name in PART_CROSS_REFS:
        lines.extend(["", f"**Verwandte CT9 / 26-27 Work Packages:** {PART_CROSS_REFS[name]}"])

    today_str = datetime.date.today().isoformat()
    lines.extend([
        "",
        "---",
        f"Synced from Suspension Planning Tool backup (`{today_str}`, see #1157). Supabase-ID: `{supa_id}` `[supabase-id:{supa_id}]`",
    ])

    links = {
        "type": {"href": type_href},
        "status": {"href": status_href},
        "priority": {"href": prio_href},
        "parent": {"href": parent_href},
        "customField4": CF_DEPT_SUSPENSION,
        "assignee": {"href": assignee_href},
        "responsible": {"href": accountable_href},
    }

    return {
        "subject": name,
        "startDate": dates["kontrolle"].isoformat(),
        "dueDate": dates["liefer"].isoformat(),
        "description": {"format": "markdown", "raw": "\n".join(lines)},
        "_links": links,
    }


def build_container_payload(subject, status_href, desc_lines, marker, parent_href=None):
    today_str = datetime.date.today().isoformat()
    full_lines = list(desc_lines) + [
        "",
        "---",
        f"Organizational container for CT9 Suspension (synced `{today_str}`, see #1157). `[ct9-suspension-container:{marker}]`",
    ]
    links = {
        "type": {"href": TYPE_FEATURE},
        "status": {"href": status_href},
        "priority": {"href": PRIO_NORMAL},
        "customField4": CF_DEPT_SUSPENSION,
    }
    if parent_href:
        links["parent"] = {"href": parent_href}
    return {
        "subject": subject,
        "description": {"format": "markdown", "raw": "\n".join(full_lines)},
        "_links": links,
    }


def wp_needs_update(cur_wp, desired_payload, check_dates=True):
    if cur_wp.get("subject") != desired_payload["subject"]:
        return True
    if check_dates:
        if cur_wp.get("startDate") != desired_payload.get("startDate"):
            return True
        if cur_wp.get("dueDate") != desired_payload.get("dueDate"):
            return True
    cur_links = cur_wp.get("_links", {})
    des_links = desired_payload.get("_links", {})
    for lk in ["type", "status", "priority", "parent", "assignee", "responsible"]:
        if lk in des_links:
            cur_href = (cur_links.get(lk) or {}).get("href")
            des_href = (des_links.get(lk) or {}).get("href")
            if cur_href != des_href:
                return True
    cur_body = strip_footer((cur_wp.get("description") or {}).get("raw") or "")
    des_body = strip_footer(desired_payload["description"]["raw"])
    if cur_body != des_body:
        return True
    return False


def sync_bauteile_to_openproject(bauteile):
    """Idempotently sync Supabase bauteile rows into OpenProject project ct9 (#1213 ct9 Suspension)."""
    base_url, auth = load_openproject_credentials()
    if not base_url or not auth:
        return "OpenProject credentials not configured locally; skipped sync."
    if not bauteile:
        return "Skipped OpenProject sync (bauteile list empty)."

    all_status_filter = urllib.parse.quote(json.dumps([{"status": {"operator": "*", "values": []}}]))
    res = api_request(base_url, "GET", f"/api/v3/projects/{PROJECT_ID}/work_packages?pageSize=500&filters={all_status_filter}", auth)
    existing_containers = {}
    existing_parts = {}
    for wp in res.get("_embedded", {}).get("elements", []):
        raw = (wp.get("description") or {}).get("raw") or ""
        for m in re.findall(r"\[ct9-suspension-container:([^\]]+)\]", raw):
            existing_containers[m] = wp
        for m in re.findall(r"\[supabase-id:([0-9a-fA-F-]+)\]", raw):
            existing_parts[m] = wp

    global_target, design_freeze = extract_global_dates(bauteile)

    by_bg = {bg: [] for bg in BAUGRUPPEN_ORDER}
    for row in bauteile:
        bg = (row.get("Baugruppe") or "Sonstiges").strip()
        by_bg.setdefault(bg, []).append(row)

    stats = {"containers_created": 0, "containers_updated": 0, "parts_created": 0, "parts_updated": 0, "parts_unchanged": 0, "parts_archived": 0}

    # 1. Ensure Root Container
    order_cnt = sum(1 for r in bauteile if is_order_part_row((r.get("Bauteil-Name") or "").strip()))
    mech_cnt = len(bauteile) - order_cnt
    active_bgs = [bg for bg, rows in by_bg.items() if rows]
    root_desc = [
        "**Grouping item for the CT9 Suspension hardware & manufacturing inventory.** Container only: no direct assignee; Gantt start/finish dates aggregate automatically from child assemblies and parts.",
        "",
        f"- **Umfang:** {len(bauteile)} Bauteile in {len(active_bgs)} Baugruppen ({mech_cnt} `Mech Part`, {order_cnt} `Order Part`)",
        f"- **Design Freeze Ziel:** {format_de(design_freeze)} (#1011)",
        f"- **Rolling Chassis Target (Suspension):** {format_de(global_target)} (vor #1012 *Driving Car*)",
        "",
        "**Verwandte Saison-Deadlines & Schnittstellen:**",
        "- Saison `26/27`: #1011 (*Design Freeze*), #1015 (*Chassis & Suspension Skeleton*), #1027 (*Aero vs. Suspension & Steering Forces*), #1028 (*Motorengehäuse*), #1153 (*Design Review 1 - MECH*), #1012 (*Driving Car*)",
        "- Software / Electronics (`ct9`): #1138 (*Chassis & Vehicle Dynamics Sensor Software*), #1123 (*CT9 Inverter Gen2 Interface*), #1124 (*APPS / Pedals Firmware*), #1125 (*BSPD / Brake Pressure*), #1131 (*Steering Firmware*)",
        "- Tooling: #1157 (*Suspension Planning Tool*)",
    ]
    root_payload = build_container_payload("ct9 Suspension", STATUS_IN_PROGRESS, root_desc, "root")

    container_ids = {}
    if "root" not in existing_containers:
        created = api_request(base_url, "POST", f"/api/v3/projects/{PROJECT_ID}/work_packages?notify=false", auth, root_payload)
        container_ids["root"] = created["id"]
        stats["containers_created"] += 1
    else:
        cur_root = existing_containers["root"]
        container_ids["root"] = cur_root["id"]
        if wp_needs_update(cur_root, root_payload, check_dates=False):
            patch_body = dict(root_payload, lockVersion=cur_root["lockVersion"])
            api_request(base_url, "PATCH", f"/api/v3/work_packages/{cur_root['id']}?notify=false", auth, patch_body)
            stats["containers_updated"] += 1

    # 2. Ensure Baugruppen & Unterbaugruppen Containers
    ordered_bgs = [bg for bg in BAUGRUPPEN_ORDER if by_bg.get(bg)] + [bg for bg in by_bg if bg not in BAUGRUPPEN_ORDER and by_bg.get(bg)]
    for bg in ordered_bgs:
        rows = by_bg[bg]
        any_active = any((r.get("Status") or "Nicht begonnen").strip() != "Nicht begonnen" for r in rows)
        bg_status = STATUS_IN_PROGRESS if any_active else STATUS_NOT_STARTED
        ubgs = sorted({
            (r.get("Unterbaugruppe") or "").strip()
            for r in rows
            if (r.get("Unterbaugruppe") or "").strip() not in ("", "Keine")
        })
        direct_names = [
            (r.get("Bauteil-Name") or "").strip()
            for r in rows
            if (r.get("Unterbaugruppe") or "").strip() in ("", "Keine")
        ]
        bg_desc = [
            f"**Grouping item for CT9 Suspension Baugruppe `{bg}`.** Container only: no direct assignee; timeline aggregates from child work packages.",
            "",
            f"- **Bauteile gesamt:** {len(rows)}",
            f"- **Unterbaugruppen ({len(ubgs)}):** {', '.join(ubgs) if ubgs else 'Keine (alle Bauteile direkt zugeordnet)'}",
        ]
        if direct_names:
            bg_desc.append(f"- **Direkte Bauteile ({len(direct_names)}):** {', '.join(direct_names)}")
        if bg in BG_CROSS_REFS:
            bg_desc.extend(["", f"**{BG_CROSS_REFS[bg]}**"])

        bg_marker = f"bg:{bg}"
        bg_parent_href = f"/api/v3/work_packages/{container_ids['root']}"
        bg_payload = build_container_payload(f"Suspension – {bg}", bg_status, bg_desc, bg_marker, bg_parent_href)

        if bg_marker not in existing_containers:
            created = api_request(base_url, "POST", f"/api/v3/projects/{PROJECT_ID}/work_packages?notify=false", auth, bg_payload)
            container_ids[bg_marker] = created["id"]
            stats["containers_created"] += 1
        else:
            cur_bg = existing_containers[bg_marker]
            container_ids[bg_marker] = cur_bg["id"]
            if wp_needs_update(cur_bg, bg_payload, check_dates=False):
                patch_body = dict(bg_payload, lockVersion=cur_bg["lockVersion"])
                api_request(base_url, "PATCH", f"/api/v3/work_packages/{cur_bg['id']}?notify=false", auth, patch_body)
                stats["containers_updated"] += 1

        for ubg in ubgs:
            u_rows = [r for r in rows if (r.get("Unterbaugruppe") or "").strip() == ubg]
            u_active = any((r.get("Status") or "Nicht begonnen").strip() != "Nicht begonnen" for r in u_rows)
            u_status = STATUS_IN_PROGRESS if u_active else STATUS_NOT_STARTED
            ubg_st_webapp = (u_rows[0].get("Unterbaugruppen-Status") or "Ausstehend").strip()
            part_names = [(r.get("Bauteil-Name") or "").strip() for r in u_rows]
            u_desc = [
                f"**Grouping item for CT9 Suspension Unterbaugruppe `{bg} → {ubg}`.** Container only: no direct assignee; timeline aggregates from child parts.",
                "",
                f"- **Unterbaugruppen-Status (Suspension Tool):** `{ubg_st_webapp}`",
                f"- **Enthaltene Bauteile ({len(u_rows)}):** {', '.join(part_names)}",
            ]
            if ubg in ("Rocker Front", "Rocker Rear"):
                u_desc.extend(["", "**Schnittstelle Sensorik:** #1139 (*Rocker angle and ride height sensing: requirements and software integration*)."])
            ubg_marker = f"ubg:{bg}:{ubg}"
            ubg_parent_href = f"/api/v3/work_packages/{container_ids[bg_marker]}"
            ubg_payload = build_container_payload(f"{bg} – {ubg}", u_status, u_desc, ubg_marker, ubg_parent_href)

            if ubg_marker not in existing_containers:
                created = api_request(base_url, "POST", f"/api/v3/projects/{PROJECT_ID}/work_packages?notify=false", auth, ubg_payload)
                container_ids[ubg_marker] = created["id"]
                stats["containers_created"] += 1
            else:
                cur_ubg = existing_containers[ubg_marker]
                container_ids[ubg_marker] = cur_ubg["id"]
                if wp_needs_update(cur_ubg, ubg_payload, check_dates=False):
                    patch_body = dict(ubg_payload, lockVersion=cur_ubg["lockVersion"])
                    api_request(base_url, "PATCH", f"/api/v3/work_packages/{cur_ubg['id']}?notify=false", auth, patch_body)
                    stats["containers_updated"] += 1

    # 3. Sync Parts (create new, patch changed, skip unchanged; with parent+name fallback if an old cached client rotated UUIDs)
    incoming_supa_ids = {(r.get("id") or "").strip() for r in bauteile if (r.get("id") or "").strip()}
    orphaned_by_key = {}
    for old_id, wp in existing_parts.items():
        if old_id not in incoming_supa_ids:
            p_href = ((wp.get("_links", {}).get("parent") or {}).get("href")) or ""
            subj = (wp.get("subject") or "").strip().lower()
            orphaned_by_key.setdefault((p_href, subj), []).append((old_id, wp))

    claimed_orphan_ids = set()
    active_supa_ids = set()
    for row in bauteile:
        supa_id = (row.get("id") or "").strip()
        if not supa_id:
            continue
        active_supa_ids.add(supa_id)
        bg = (row.get("Baugruppe") or "Sonstiges").strip()
        ubg_raw = (row.get("Unterbaugruppe") or "").strip()
        ubg = ubg_raw if ubg_raw and ubg_raw != "Keine" else None
        parent_marker = f"ubg:{bg}:{ubg}" if ubg else f"bg:{bg}"
        parent_href = f"/api/v3/work_packages/{container_ids[parent_marker]}"

        desired = build_part_payload(row, global_target, parent_href)
        cur_wp = existing_parts.get(supa_id)
        adopted_orphan = False
        if cur_wp is None:
            key = (parent_href, desired["subject"].strip().lower())
            candidates = orphaned_by_key.get(key) or []
            if candidates:
                old_id, cur_wp = candidates.pop(0)
                claimed_orphan_ids.add(old_id)
                adopted_orphan = True

        if cur_wp is None:
            # Omit null assignee/responsible keys on POST for clean creation
            post_payload = json.loads(json.dumps(desired))
            for opt_k in ("assignee", "responsible"):
                if not post_payload["_links"].get(opt_k, {}).get("href"):
                    post_payload["_links"].pop(opt_k, None)
            api_request(base_url, "POST", f"/api/v3/projects/{PROJECT_ID}/work_packages?notify=false", auth, post_payload)
            stats["parts_created"] += 1
        else:
            if adopted_orphan or wp_needs_update(cur_wp, desired, check_dates=True):
                patch_body = dict(desired, lockVersion=cur_wp["lockVersion"])
                api_request(base_url, "PATCH", f"/api/v3/work_packages/{cur_wp['id']}?notify=false", auth, patch_body)
                stats["parts_updated"] += 1
            else:
                stats["parts_unchanged"] += 1

    # 4. If a part was genuinely deleted in Supabase, mark it Rejected in OpenProject (never hard-delete)
    for old_supa_id, cur_wp in existing_parts.items():
        if old_supa_id not in active_supa_ids and old_supa_id not in claimed_orphan_ids:
            cur_st_href = (cur_wp.get("_links", {}).get("status") or {}).get("href")
            if cur_st_href != STATUS_REJECTED:
                api_request(base_url, "PATCH", f"/api/v3/work_packages/{cur_wp['id']}?notify=false", auth, {
                    "lockVersion": cur_wp["lockVersion"],
                    "_links": {"status": {"href": STATUS_REJECTED}},
                })
                stats["parts_archived"] += 1

    return (
        f"OpenProject Sync OK: parts(created={stats['parts_created']}, updated={stats['parts_updated']}, "
        f"unchanged={stats['parts_unchanged']}, archived={stats['parts_archived']}), "
        f"containers(created={stats['containers_created']}, updated={stats['containers_updated']})"
    )


if __name__ == "__main__":
    script_dir = os.path.dirname(os.path.abspath(__file__))
    auto_dir = os.path.join(os.path.dirname(script_dir), "backups", "auto")
    files = sorted([f for f in os.listdir(auto_dir) if f.startswith("bauteile_backup_") and f.endswith(".json")])
    if not files:
        print("No local bauteile_backup_*.json found.")
    else:
        latest_path = os.path.join(auto_dir, files[-1])
        data = json.load(open(latest_path, encoding="utf-8"))
        print(sync_bauteile_to_openproject(data))
