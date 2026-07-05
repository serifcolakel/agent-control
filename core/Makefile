.PHONY: all build build-darwin build-linux build-windows test clean vet

GO      ?= go
BINDIR  ?= bin
MODULE  := github.com/serifcolakel/agent-control/core

all: build

# ── Build all platforms ────────────────────────────────────────────────────

build: build-darwin build-linux build-windows

build-darwin:
	@mkdir -p $(BINDIR)/darwin
	GOOS=darwin GOARCH=arm64 $(GO) build -o $(BINDIR)/darwin/agent-runner   ./cmd/runner
	GOOS=darwin GOARCH=arm64 $(GO) build -o $(BINDIR)/darwin/agent-office   ./cmd/office
	@echo "  → darwin/arm64: $(BINDIR)/darwin/agent-runner, $(BINDIR)/darwin/agent-office"

build-darwin-amd64:
	@mkdir -p $(BINDIR)/darwin-amd64
	GOOS=darwin GOARCH=amd64 $(GO) build -o $(BINDIR)/darwin-amd64/agent-runner ./cmd/runner
	GOOS=darwin GOARCH=amd64 $(GO) build -o $(BINDIR)/darwin-amd64/agent-office ./cmd/office
	@echo "  → darwin/amd64: $(BINDIR)/darwin-amd64/agent-runner, $(BINDIR)/darwin-amd64/agent-office"

build-linux:
	@mkdir -p $(BINDIR)/linux
	GOOS=linux GOARCH=amd64 $(GO) build -o $(BINDIR)/linux/agent-runner   ./cmd/runner
	GOOS=linux GOARCH=amd64 $(GO) build -o $(BINDIR)/linux/agent-office   ./cmd/office
	@echo "  → linux/amd64: $(BINDIR)/linux/agent-runner, $(BINDIR)/linux/agent-office"

build-linux-arm:
	@mkdir -p $(BINDIR)/linux-arm
	GOOS=linux GOARCH=arm64 $(GO) build -o $(BINDIR)/linux-arm/agent-runner ./cmd/runner
	GOOS=linux GOARCH=arm64 $(GO) build -o $(BINDIR)/linux-arm/agent-office ./cmd/office
	@echo "  → linux/arm64: $(BINDIR)/linux-arm/agent-runner, $(BINDIR)/linux-arm/agent-office"

build-windows:
	@mkdir -p $(BINDIR)/windows
	GOOS=windows GOARCH=amd64 $(GO) build -o $(BINDIR)/windows/agent-runner.exe ./cmd/runner
	GOOS=windows GOARCH=amd64 $(GO) build -o $(BINDIR)/windows/agent-office.exe ./cmd/office
	@echo "  → windows/amd64: $(BINDIR)/windows/agent-runner.exe, $(BINDIR)/windows/agent-office.exe"

# ── Verify ─────────────────────────────────────────────────────────────────

test:
	$(GO) test -v ./... 2>&1

vet:
	$(GO) vet ./...

# ── Clean ──────────────────────────────────────────────────────────────────

clean:
	rm -rf $(BINDIR)/
	@echo "  → cleaned $(BINDIR)/"
