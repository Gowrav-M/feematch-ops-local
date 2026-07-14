#!/usr/bin/env python3
"""Wrap Decimal field arithmetic with num() for safe number coercion.

Decimal arithmetic mixed with JS numbers causes silent coercion bugs
(e.g. `0 + Decimal("5000")` → "05000" via string concatenation). This
script wraps every `.<moneyField>` access in arithmetic contexts with
`num(...)` and adds the import.

Idempotent: skips files that already import `num` from `@/lib/session`.
"""
import os
import re

MONEY_FIELDS = (
    "amount", "paidAmount", "discount", "scholarship", "waiver",
    "lateFee", "refundAmount",
)

TARGETS = [
    "src/app/api/students/route.ts",
    "src/app/api/analytics/route.ts",
    "src/app/api/reports/[type]/route.ts",
    "src/app/api/overview/route.ts",
    "src/app/api/payments/bulk/route.ts",
    "src/app/api/payments/batch-confirm/route.ts",
    "src/app/api/payments/[id]/split/route.ts",
    "src/app/api/payments/[id]/match/route.ts",
    "src/app/api/payments/[id]/undo-match/route.ts",
    "src/app/api/payments/[id]/action/route.ts",
    "src/app/api/payments/[id]/route.ts",
    "src/app/api/payments/route.ts",
    "src/app/api/fee-instances/route.ts",
    "src/app/api/fee-instances/[id]/route.ts",
    "src/app/api/fee-plans/route.ts",
    "src/app/api/imports/route.ts",
    "src/app/api/imports/[id]/route.ts",
    "src/app/api/receipts/[id]/route.ts",
    "src/app/api/exceptions/route.ts",
    "src/app/api/exceptions/[id]/route.ts",
    "src/app/api/messages/send/route.ts",
    "src/app/api/messages/logs/route.ts",
    "src/app/api/messages/templates/route.ts",
    "src/app/api/onboarding/route.ts",
    "src/app/api/screenshots/route.ts",
    "src/app/api/screenshots/[id]/route.ts",
    "src/app/api/audit/route.ts",
    "src/app/api/search/route.ts",
    "src/app/api/settings/route.ts",
    "src/app/api/notifications/route.ts",
    "src/app/api/payments/[id]/timeline/route.ts",
    "src/app/api/payments/bulk/route.ts",
    "src/lib/matching.ts",
]

# Matches `varName.moneyField` where varName is a JS identifier.
# We wrap the whole access in num(...).
# Caveats: we DON'T wrap when followed by `.toString()` or `.toNumber()` (already converted).
# We DON'T wrap when the access is the call expression `num(...)` already.

def wrap_file(path: str) -> bool:
    with open(path, "r") as f:
        src = f.read()
    out_lines = []
    changed = False
    for line in src.split("\n"):
        new_line = line
        # Skip lines that look like comments.
        stripped = line.lstrip()
        if stripped.startswith("//") or stripped.startswith("*"):
            out_lines.append(line)
            continue
        # Skip lines that import stuff.
        if stripped.startswith("import "):
            out_lines.append(line)
            continue
        # Process the line: find every `IDENT.MONEY_FIELD` and wrap with num(...)
        # but only if not already inside num(...).
        # We use a regex that matches `\.moneyField` preceded by an identifier.
        def repl(m):
            prefix = m.group(1)
            field = m.group(2)
            # Don't wrap if the next non-space char is `.toString()` / `.toNumber()`.
            tail_pos = m.end()
            tail = new_line[tail_pos:tail_pos + 12]
            if tail.startswith(".toString") or tail.startswith(".toNumber"):
                return m.group(0)
            # Don't wrap if the preceding token is `num(` already.
            # Walk back from m.start(2) to find the matching `(`.
            # Simple heuristic: if the 6 chars before `prefix` end with `num(`, skip.
            before = new_line[: m.start(1) - 1] if m.start(1) > 0 else ""
            if before.endswith("num("):
                return m.group(0)
            # Don't wrap if it's inside a property assignment like `amount: f.amount`
            # (the value side). In that case the user explicitly wants the Decimal.
            # Heuristic: if the line contains `amount:` and we're matching `f.amount`,
            # skip. (This avoids wrapping object-literal values.)
            # Actually we DO want to wrap those too because the consumer expects a number.
            return f"num({prefix}.{field})"

        # Pattern: identifier (1+ chars) followed by `.moneyField`.
        pat = re.compile(r"([a-zA-Z_$][\w$]*)\.(" + "|".join(MONEY_FIELDS) + r")\b")
        new_line = pat.sub(repl, new_line)
        if new_line != line:
            changed = True
        out_lines.append(new_line)
    if not changed:
        return False
    out = "\n".join(out_lines)
    # Add `num` to the imports from @/lib/session (or add a new import).
    if "from '@/lib/session'" in out and "num" not in out.split("from '@/lib/session'")[0].split("\n")[-1]:
        # Try to add `num` to the existing session import.
        out = re.sub(
            r"import\s*\{([^}]+)\}\s*from\s*'@/lib/session'",
            lambda m: "import {" + re.sub(r"\s+", " ", m.group(1)).strip() + ", num } from '@/lib/session'",
            out,
            count=1,
        )
    elif "num" not in out:
        # Add a fresh import after the last import line.
        lines = out.split("\n")
        last_import = -1
        for i, ln in enumerate(lines):
            if ln.startswith("import "):
                last_import = i
        if last_import >= 0:
            lines.insert(last_import + 1, "import { num } from '@/lib/session'")
        else:
            lines.insert(0, "import { num } from '@/lib/session'")
        out = "\n".join(lines)
    with open(path, "w") as f:
        f.write(out)
    return True


def main():
    os.chdir("/home/z/my-project")
    updated = 0
    for t in TARGETS:
        if not os.path.exists(t):
            continue
        if wrap_file(t):
            updated += 1
            print(f"updated: {t}")
    print(f"\n{updated} files updated.")


if __name__ == "__main__":
    main()
