package provider

import (
	"regexp"

	"github.com/serifcolakel/agent-control/core/internal/models"
)

// ProviderAdapter is the interface every provider must implement.
type ProviderAdapter interface {
	Run(task models.Task, memory models.MemoryContext, prompt string) models.ProviderResult
	PreflightCheck() models.ProviderResult
}

// DefaultPreflightCheck returns a trivial pass result for providers that
// don't need a real pre-flight.
func DefaultPreflightCheck() models.ProviderResult {
	return models.ProviderResult{
		Status:  "completed",
		Summary: "Pre-flight check skipped or not applicable.",
	}
}

// DetectQuotaError scans text for known quota / rate-limit / auth patterns.
var quotaPatterns = []struct {
	re   *regexp.Regexp
	desc string
}{
	{regexp.MustCompile(`(?i)(rate\s*limit|quota\s*exceeded|usage\s*limit|limit\s*reached)`), "Rate limit or quota exceeded"},
	{regexp.MustCompile(`(?i)(insufficient\s*(funds|balance|credit)|credit\s*balance\s*too\s*low)`), "Insufficient credit/funds"},
	{regexp.MustCompile(`(?i)(unauthorized|invalid\s*api\s*key|api\s*key\s*invalid|authentication\s*failed|auth\s*failed)`), "Invalid or unauthorized API key"},
	{regexp.MustCompile(`\b(429|401)\b`), "HTTP error 429 (Too Many Requests) or 401 (Unauthorized) detected"},
}

func DetectQuotaError(text string) string {
	if text == "" {
		return ""
	}
	for _, p := range quotaPatterns {
		if p.re.MatchString(text) {
			return p.desc
		}
	}
	return ""
}
