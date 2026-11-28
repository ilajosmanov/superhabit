import re
import sys

text = sys.stdin.read()
for line in text.splitlines():
    if line.startswith(("Error:", "Model checking completed")) or "distinct states found" in line:
        print(line)
before = {}
for block in re.split(r"\n(?=State \d+:)", text):
    step = re.match(r"State (\d+): <(\w+)", block)
    if not step:
        continue
    now = dict(re.findall(r"/\\ (\w+) = (.+)", block))
    changed = {k: v for k, v in now.items() if before.get(k) != v}
    print(f"{step.group(1):>3} {step.group(2):<14} {changed if before else ''}")
    before = now
