#!/usr/bin/env bash
# agent-guard.sh — Runtime policy enforcement for Agent Control
#
# Layer 3 of the Agent Governance as Code framework.
# Run as a pre-commit hook or directly before committing.
#
# Usage:
#   ./agent-guard.sh              # Check staged files
#   ./agent-guard.sh --check-all  # Check all Python files (no git needed)
#   ./agent-guard.sh --bypass-reason "emergency hotfix: server down"
#
# Exit codes:
#   0 — all checks passed
#   1 — policy violation found
#   2 — bypass used (logged to audit log)

set -euo pipefail

POLICY_FILE="AGENTS.policy.json"
AUDIT_LOG="data/agent-guard-audit.log"
BYPASS_REASON=""
CHECK_ALL=false

# ── Parse args ────────────────────────────────────────────────────────────────

for arg in "$@"; do
  case "$arg" in
    --bypass-reason)
      shift
      BYPASS_REASON="${1:-}"
      ;;
    --bypass-reason=*)
      BYPASS_REASON="${arg#*=}"
      ;;
    --check-all)
      CHECK_ALL=true
      ;;
  esac
done

# ── Colors ────────────────────────────────────────────────────────────────────

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
NC='\033[0m' # No Color

log_ok()   { echo -e "${GREEN}  ✓${NC} $1"; }
log_fail() { echo -e "${RED}  ✗${NC} $1"; }
log_warn() { echo -e "${YELLOW}  ⚠${NC} $1"; }
log_info() { echo -e "${CYAN}  →${NC} $1"; }

VIOLATIONS=0

# ── Bypass handling ───────────────────────────────────────────────────────────

if [[ -n "$BYPASS_REASON" ]]; then
  mkdir -p "$(dirname "$AUDIT_LOG")"
  TIMESTAMP=$(date -u +"%Y-%m-%dT%H:%M:%SZ")
  USER_IDENT=$(whoami)
  echo "${TIMESTAMP} BYPASS user=${USER_IDENT} reason=${BYPASS_REASON}" >> "$AUDIT_LOG"
  log_warn "Bypass used — logged to ${AUDIT_LOG}"
  log_warn "Reason: ${BYPASS_REASON}"
  exit 2
fi

# ── Header ────────────────────────────────────────────────────────────────────

echo ""
echo -e "${CYAN}╔══════════════════════════════════════════════╗${NC}"
echo -e "${CYAN}║         agent-guard.sh — Policy Check        ║${NC}"
echo -e "${CYAN}╚══════════════════════════════════════════════╝${NC}"
echo ""

# ── Gate 1: AGENTS.md must exist and be readable ─────────────────────────────

log_info "Gate 1: Checking AGENTS.md..."
if [[ -f "AGENTS.md" ]]; then
  log_ok "AGENTS.md exists"
else
  log_fail "AGENTS.md not found — governance contract missing"
  VIOLATIONS=$((VIOLATIONS + 1))
fi

# ── Gate 2: Check staged files are in allowed scope ──────────────────────────

log_info "Gate 2: Checking staged file scope..."

FORBIDDEN_STAGED=()

if [[ "$CHECK_ALL" == "false" ]] && git rev-parse --git-dir > /dev/null 2>&1; then
  STAGED_FILES=$(git diff --cached --name-only 2>/dev/null || true)

  FORBIDDEN_PATTERNS=(
    "^desktop/"
    "^\.git/"
    "^registry\.json$"
    "\.env"
    "^\.env"
    "^engine/data/"
    "^data/agents/"
  )

  for file in $STAGED_FILES; do
    for pattern in "${FORBIDDEN_PATTERNS[@]}"; do
      if echo "$file" | grep -qE "$pattern"; then
        FORBIDDEN_STAGED+=("$file (matches forbidden: $pattern)")
        break
      fi
    done
  done

  if [[ ${#FORBIDDEN_STAGED[@]} -eq 0 ]]; then
    log_ok "All staged files are in allowed scope"
  else
    for f in "${FORBIDDEN_STAGED[@]}"; do
      log_fail "Forbidden staged file: $f"
    done
    VIOLATIONS=$((VIOLATIONS + ${#FORBIDDEN_STAGED[@]}))
  fi
else
  log_warn "Skipping staged file check (--check-all mode or not in git repo)"
fi

# ── Gate 3: Check for forbidden git command patterns in staged diffs ──────────

log_info "Gate 3: Checking for forbidden command patterns in staged changes..."

if [[ "$CHECK_ALL" == "false" ]] && git rev-parse --git-dir > /dev/null 2>&1; then
  STAGED_DIFF=$(git diff --cached 2>/dev/null || true)

  FORBIDDEN_GIT_CMDS=(
    "git add -A"
    "git add \."
    "git reset --hard"
    "git push --force"
    "git push -f"
    "git rebase -i"
  )

  FOUND_FORBIDDEN_CMDS=()
  for cmd in "${FORBIDDEN_GIT_CMDS[@]}"; do
    if echo "$STAGED_DIFF" | grep -qF "+${cmd}" 2>/dev/null; then
      FOUND_FORBIDDEN_CMDS+=("$cmd")
    fi
  done

  if [[ ${#FOUND_FORBIDDEN_CMDS[@]} -eq 0 ]]; then
    log_ok "No forbidden git commands found in staged changes"
  else
    for cmd in "${FOUND_FORBIDDEN_CMDS[@]}"; do
      log_fail "Forbidden git command added to code: '${cmd}'"
    done
    VIOLATIONS=$((VIOLATIONS + ${#FOUND_FORBIDDEN_CMDS[@]}))
  fi
fi

# ── Gate 4: Python syntax check ───────────────────────────────────────────────

log_info "Gate 4: Python syntax check..."

PYTHON_FILES_TO_CHECK=()

if [[ "$CHECK_ALL" == "true" ]]; then
  # Check all Python files in scope
  while IFS= read -r -d '' f; do
    PYTHON_FILES_TO_CHECK+=("$f")
  done < <(find . -maxdepth 2 -name "*.py" \
    -not -path "./desktop/*" \
    -not -path "./.git/*" \
    -not -path "./engine/data/*" \
    -print0 2>/dev/null)
else
  # Only check staged Python files
  if git rev-parse --git-dir > /dev/null 2>&1; then
    while IFS= read -r f; do
      [[ "$f" == *.py ]] && PYTHON_FILES_TO_CHECK+=("$f")
    done < <(git diff --cached --name-only 2>/dev/null || true)
  fi
fi

SYNTAX_ERRORS=0
for f in "${PYTHON_FILES_TO_CHECK[@]}"; do
  if [[ -f "$f" ]]; then
    if python3 -m py_compile "$f" 2>/dev/null; then
      log_ok "Syntax OK: $f"
    else
      log_fail "Syntax error: $f"
      python3 -m py_compile "$f" 2>&1 | sed 's/^/    /'
      SYNTAX_ERRORS=$((SYNTAX_ERRORS + 1))
    fi
  fi
done

if [[ $SYNTAX_ERRORS -eq 0 ]]; then
  [[ ${#PYTHON_FILES_TO_CHECK[@]} -gt 0 ]] || log_warn "No Python files to check"
else
  VIOLATIONS=$((VIOLATIONS + SYNTAX_ERRORS))
fi

# ── Gate 5: Engine package import check ──────────────────────────────────────

log_info "Gate 5: Engine package import check..."

if python3 -c "import engine" 2>/dev/null; then
  log_ok "import engine — OK"
else
  log_fail "import engine failed:"
  python3 -c "import engine" 2>&1 | sed 's/^/    /'
  VIOLATIONS=$((VIOLATIONS + 1))
fi

# ── Gate 6: Commit message format check ──────────────────────────────────────

log_info "Gate 6: Commit message format check..."

if [[ "$CHECK_ALL" == "false" ]] && git rev-parse --git-dir > /dev/null 2>&1; then
  COMMIT_MSG_FILE=".git/COMMIT_EDITMSG"
  if [[ -f "$COMMIT_MSG_FILE" ]]; then
    COMMIT_MSG=$(head -1 "$COMMIT_MSG_FILE")
    COMMIT_PATTERN='^(feat|fix|refactor|docs|test|chore|perf|extract)\([a-z_]+\): .+'
    if echo "$COMMIT_MSG" | grep -qE "$COMMIT_PATTERN"; then
      log_ok "Commit message format OK: '${COMMIT_MSG}'"
    else
      log_fail "Commit message format invalid: '${COMMIT_MSG}'"
      log_fail "Expected: <type>(<scope>): <description>"
      log_fail "Valid types: feat|fix|refactor|docs|test|chore|perf|extract"
      VIOLATIONS=$((VIOLATIONS + 1))
    fi
  else
    log_warn "No commit message found — skipping format check"
  fi
fi

# ── Summary ───────────────────────────────────────────────────────────────────

echo ""
echo -e "${CYAN}──────────────────────────────────────────────${NC}"

if [[ $VIOLATIONS -eq 0 ]]; then
  echo -e "${GREEN}  ✓ All gates passed. Proceeding with commit.${NC}"
  echo ""
  exit 0
else
  echo -e "${RED}  ✗ ${VIOLATIONS} violation(s) found. Commit blocked.${NC}"
  echo ""
  echo -e "${YELLOW}  To bypass (emergency only):${NC}"
  echo -e "  ${CYAN}./agent-guard.sh --bypass-reason \"reason here\"${NC}"
  echo ""
  exit 1
fi
