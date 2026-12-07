import datetime
import json
import os
import urllib.request

from sync_openproject import sync_bauteile_to_openproject

SUPABASE_URL = 'https://dxxizztzvwnlwruxwmrw.supabase.co/rest/v1'
SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImR4eGl6enR6dndubHdydXh3bXJ3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTAxODY1NjcsImV4cCI6MjEwNTc2MjU2N30.0-zKgzFWCqCXyhb7uCv1IGQtvzuWRoRrJ7ja6QbDCsQ'

script_dir = os.path.dirname(os.path.abspath(__file__))
project_dir = os.path.dirname(script_dir)
backup_dir = os.path.join(project_dir, 'backups', 'auto')
os.makedirs(backup_dir, exist_ok=True)
log_path = os.path.join(backup_dir, 'backup_sync.log')


def append_log(msg):
    ts = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    line = f"[{ts}] {msg}"
    print(line)
    try:
        with open(log_path, 'a', encoding='utf-8') as lf:
            lf.write(line + "\n")
    except Exception:
        pass


timestamp = datetime.datetime.now().strftime("%Y-%m-%d_%H-%M-%S")
counts = {}
bauteile_rows = None
backup_errors = []

for table in ['bauteile', 'lieferanten', 'normteile']:
    req = urllib.request.Request(
        f"{SUPABASE_URL}/{table}?select=*",
        headers={
            'apikey': SUPABASE_KEY,
            'Authorization': f'Bearer {SUPABASE_KEY}'
        }
    )
    try:
        with urllib.request.urlopen(req, timeout=25) as response:
            raw_text = response.read().decode('utf-8')
            parsed = json.loads(raw_text)
            counts[table] = len(parsed) if isinstance(parsed, list) else 0
            if table == 'bauteile' and isinstance(parsed, list):
                bauteile_rows = parsed
            file_path = os.path.join(backup_dir, f"{table}_backup_{timestamp}.json")
            with open(file_path, 'w', encoding='utf-8') as f:
                f.write(raw_text)
    except Exception as e:
        backup_errors.append(f"{table}: {e}")

# Clean up old JSON backups (keep last 30 days)
now = datetime.datetime.now()
for filename in os.listdir(backup_dir):
    if not filename.endswith('.json'):
        continue
    file_path = os.path.join(backup_dir, filename)
    if os.path.isfile(file_path):
        mtime = datetime.datetime.fromtimestamp(os.path.getmtime(file_path))
        if (now - mtime).days > 30:
            try:
                os.remove(file_path)
            except Exception:
                pass

# Sync latest bauteile directly to OpenProject ct9
op_summary = "OpenProject sync skipped (no bauteile loaded)"
if bauteile_rows is not None:
    try:
        op_summary = sync_bauteile_to_openproject(bauteile_rows)
    except Exception as e:
        op_summary = f"OpenProject Sync ERROR: {e}"

if backup_errors:
    append_log(f"Backup ERRORS ({'; '.join(backup_errors)}) | {op_summary}")
else:
    append_log(
        f"Backup OK (bauteile={counts.get('bauteile', 0)}, "
        f"lieferanten={counts.get('lieferanten', 0)}, "
        f"normteile={counts.get('normteile', 0)}) | {op_summary}"
    )
