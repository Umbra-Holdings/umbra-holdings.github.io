from pathlib import Path
import re
import subprocess

html = Path("index.html").read_text(encoding="utf-8")
scripts = re.findall(r"<script>(.*?)</script>", html, flags=re.S)
assert len(scripts) == 1, f"Expected one inline application script, found {len(scripts)}"
Path("/tmp/umbra-inline.js").write_text(scripts[0], encoding="utf-8")
subprocess.run(["node", "--check", "/tmp/umbra-inline.js"], check=True)

required = [
    'data-go="budgets"', 'id="budgets"', 'budgetForm', 'renderBudgets',
    'id="cardControlsForm"', 'cardLimit', 'supportTicketForm',
    'supportTickets', 'id="notifications"', 'id="analytics"',
    'id="savingsGoals"', 'id="security"', 'transfer_between_demo_accounts',
    'record_demo_operation', 'demo_workspaces', 'faqSearch'
]
missing = [item for item in required if item not in html]
assert not missing, "Missing expected customer feature(s): " + ", ".join(missing)
assert "firebase" not in html.lower(), "Firebase reference found: this release must remain Supabase-only"
assert "umbra-financial-banking-v32" in Path("sw.js").read_text(encoding="utf-8")
print("UMBRA static checks passed; inline JavaScript syntax is valid.")
