package cron

import (
	"fmt"
	"regexp"
	"strconv"
	"strings"
	"time"
)

// field limits
var limits = []struct {
	lo, hi int
}{
	{0, 59},  // minute
	{0, 23},  // hour
	{1, 31},  // day-of-month
	{1, 12},  // month
	{0, 7},   // day-of-week
}

var fieldNames = []string{"minute", "hour", "day-of-month", "month", "day-of-week"}

// Validate checks a 5-field cron expression. Returns error string or empty.
func Validate(expr string) string {
	raw := strings.TrimSpace(expr)
	if raw == "" {
		return "Cron expression is empty"
	}
	parts := strings.Fields(raw)
	if len(parts) != 5 {
		return fmt.Sprintf("Cron expression must have exactly 5 fields, got %d: %s", len(parts), raw)
	}
	for i, part := range parts {
		if err := validateField(part, limits[i].lo, limits[i].hi); err != "" {
			return fmt.Sprintf("Invalid %s field '%s': %s", fieldNames[i], part, err)
		}
	}
	return ""
}

func validateField(raw string, lo, hi int) string {
	if raw == "*" {
		return ""
	}
	if strings.HasPrefix(raw, "*/") {
		step, err := strconv.Atoi(raw[2:])
		if err != nil || step < 1 {
			return "step must be >= 1"
		}
		return ""
	}
	re := regexp.MustCompile(`^[\d,\-]+$`)
	if !re.MatchString(raw) {
		return "unexpected characters"
	}
	for _, token := range strings.Split(raw, ",") {
		if strings.Contains(token, "-") {
			parts := strings.SplitN(token, "-", 2)
			a, err1 := strconv.Atoi(parts[0])
			b, err2 := strconv.Atoi(parts[1])
			if err1 != nil || err2 != nil {
				return fmt.Sprintf("invalid range '%s'", token)
			}
			if a < lo || a > hi || b < lo || b > hi {
				return fmt.Sprintf("value %s out of range [%d, %d]", token, lo, hi)
			}
		} else {
			v, err := strconv.Atoi(token)
			if err != nil {
				return fmt.Sprintf("invalid value '%s'", token)
			}
			if v < lo || v > hi {
				return fmt.Sprintf("value %d out of range [%d, %d]", v, lo, hi)
			}
		}
	}
	return ""
}

// NextRun returns the next datetime matching the cron expression after `after`.
// Returns nil if no match is found within ~2 years.
func NextRun(expr string, after time.Time) *time.Time {
	parts := strings.Fields(strings.TrimSpace(expr))
	if len(parts) != 5 {
		return nil
	}

	dt := after.Truncate(time.Minute).Add(time.Minute)

	// Safety limit: ~2 years
	for range 1_051_200 {
		if fieldMatch(parts[0], dt.Minute(), 0, 59) &&
			fieldMatch(parts[1], dt.Hour(), 0, 23) &&
			fieldMatch(parts[2], dt.Day(), 1, 31) &&
			fieldMatch(parts[3], int(dt.Month()), 1, 12) &&
			cronDowMatch(parts[4], dt.Weekday()) {
			return &dt
		}
		dt = dt.Add(time.Minute)
	}
	return nil
}

func fieldMatch(pattern string, value, lo, hi int) bool {
	if pattern == "*" {
		return true
	}
	if strings.HasPrefix(pattern, "*/") {
		step, _ := strconv.Atoi(pattern[2:])
		if step == 0 {
			return false
		}
		return value%step == 0
	}
	if strings.Contains(pattern, ",") {
		for _, v := range strings.Split(pattern, ",") {
			n, _ := strconv.Atoi(strings.TrimSpace(v))
			if n == value {
				return true
			}
		}
		return false
	}
	if strings.Contains(pattern, "-") {
		parts := strings.SplitN(pattern, "-", 2)
		a, _ := strconv.Atoi(parts[0])
		b, _ := strconv.Atoi(parts[1])
		return value >= a && value <= b
	}
	n, _ := strconv.Atoi(pattern)
	return n == value
}

func cronDowMatch(pattern string, weekday time.Weekday) bool {
	// Python weekday: 0=Mon..6=Sun, Go weekday: 0=Sun..6=Sat
	// Cron: 0=Sun, 1=Mon..6=Sat, 7=Sun
	// Convert Go weekday to cron DOW:
	var cronDow int
	if weekday == time.Sunday {
		cronDow = 0
	} else {
		cronDow = int(weekday) + 1
	}
	expanded := strings.ReplaceAll(pattern, "7", "0")
	return fieldMatch(expanded, cronDow, 0, 6)
}
