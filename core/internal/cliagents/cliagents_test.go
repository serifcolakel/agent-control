package cliagents

import (
	"strings"
	"testing"
)

func TestRenderQuotesScalarValues(t *testing.T) {
	got := Render(Agent{
		Tool:        "opencode",
		Name:        "fe-developer-agent",
		Description: "123123 description",
		Content:     "You are a frontend developer.",
	})
	if !strings.Contains(got, `description: "123123 description"`) {
		t.Fatalf("description must be quoted, got:\n%s", got)
	}
	if !strings.Contains(got, `mode: "primary"`) {
		t.Fatalf("mode must be quoted, got:\n%s", got)
	}
}

func TestRenderPerTool(t *testing.T) {
	cases := []struct {
		tool string
		want string
	}{
		{"opencode", `description: "desc"`},
		{"claude", `name: "agent"`},
		{"gemini", `kind: local`},
		{"copilot", `description: "desc"`},
	}
	for _, c := range cases {
		got := Render(Agent{Tool: c.tool, Name: "agent", Description: "desc", Content: "body"})
		if !strings.Contains(got, c.want) {
			t.Errorf("%s render missing %q, got:\n%s", c.tool, c.want, got)
		}
	}
}

func TestNormalizeName(t *testing.T) {
	cases := map[string]string{
		"fe-developer-agent copy": "fe-developer-agent-copy",
		"  My Agent!!  ":          "my-agent",
		"Already-Good.name":       "already-good.name",
	}
	for in, want := range cases {
		if got := normalizeName(in); got != want {
			t.Errorf("normalizeName(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestRenderCodexTOML(t *testing.T) {
	got := Render(Agent{Tool: "codex", Name: "agent", Description: "123123 description", Content: "body"})
	if !strings.Contains(got, `description = "123123 description"`) {
		t.Fatalf("codex description must be quoted, got:\n%s", got)
	}
}
