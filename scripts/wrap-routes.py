#!/usr/bin/env python3
"""Bulk-wrap API route handlers with try/catch for auth errors.

Updates every route file under src/app/api/ to:
  1. Add an import for `handleApiError` from `@/lib/api-handler`.
  2. Wrap each `export async function GET/POST/PATCH/DELETE` body in
     `try { ... } catch (e) { const r = handleApiError(e); if (r) return r; throw e }`.

Idempotent: skips files that already import `handleApiError`.
"""
import os
import re
import sys

ROUTES_DIR = "src/app/api"
IMPORT_LINE = "import { handleApiError } from '@/lib/api-handler'"

HTTP_METHODS = ("GET", "POST", "PATCH", "PUT", "DELETE", "HEAD", "OPTIONS")


def find_route_files(root: str):
    out = []
    for dirpath, _dirs, files in os.walk(root):
        for fn in files:
            if fn == "route.ts":
                out.append(os.path.join(dirpath, fn))
    return out


def wrap_function_body(source: str, method: str) -> str:
    """Wrap `export async function METHOD(...) { BODY }` with try/catch.

    Returns the updated source. If the function body already starts with
    `try {`, skips (idempotency).
    """
    pattern = re.compile(
        r"(export\s+async\s+function\s+" + method + r"\s*\([^)]*\)\s*(?::[^{]*)?{)\s*(.*)",
        re.DOTALL,
    )
    m = pattern.search(source)
    if not m:
        return source
    sig = m.group(1)
    rest = m.group(2)
    # Find the matching closing brace of the function. We do this by counting
    # braces starting from the opening { in the signature.
    start_idx = source.index(sig) + len(sig)
    depth = 1
    i = start_idx
    while i < len(source) and depth > 0:
        c = source[i]
        if c == "{":
            depth += 1
        elif c == "}":
            depth -= 1
        i += 1
    body = source[start_idx : i - 1]
    # Idempotency: skip if body already starts with `try {`
    stripped = body.lstrip()
    if stripped.startswith("try {"):
        return source
    new_body = (
        "  try {\n"
        + body.rstrip()
        + "\n  } catch (e) {\n"
        + "    const r = handleApiError(e)\n"
        + "    if (r) return r\n"
        + "    throw e\n"
        + "  }\n"
    )
    return source[: start_idx - len(sig)] + sig + "\n" + new_body + source[i - 1 :]


def process_file(path: str) -> bool:
    with open(path, "r") as f:
        src = f.read()
    if "handleApiError" in src:
        return False
    out = src
    for method in HTTP_METHODS:
        out = wrap_function_body(out, method)
    if out == src:
        return False
    # Add the import after the last existing import line.
    lines = out.split("\n")
    last_import_idx = -1
    for i, line in enumerate(lines):
        if line.startswith("import ") or (line.startswith("} from") and i > 0):
            last_import_idx = i
    if last_import_idx >= 0:
        lines.insert(last_import_idx + 1, IMPORT_LINE)
    else:
        lines.insert(0, IMPORT_LINE)
    out = "\n".join(lines)
    with open(path, "w") as f:
        f.write(out)
    return True


def main():
    routes = find_route_files(ROUTES_DIR)
    updated = 0
    for r in routes:
        if process_file(r):
            updated += 1
            print(f"updated: {r}")
    print(f"\n{updated}/{len(routes)} route files updated.")


if __name__ == "__main__":
    os.chdir("/home/z/my-project")
    main()
