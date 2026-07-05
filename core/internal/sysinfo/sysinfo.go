package sysinfo

import (
	"bufio"
	"bytes"
	"os/exec"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"time"
)

var (
	servicesCache     []map[string]any
	servicesCacheTime time.Time
	servicesMu        sync.Mutex
	servicesTTL       = 6 * time.Second

	sysinfoCache     map[string]any
	sysinfoCacheTime time.Time
	sysinfoMu        sync.Mutex
	sysinfoTTL       = 4 * time.Second
)

func systemInfoFromMap(m map[string]any) SystemInfo {
	info := SystemInfo{}
	if procs, ok := m["processes"].([]map[string]any); ok {
		info.Processes = procs
	}
	if v, ok := m["opencode_active"].(bool); ok {
		info.OpenCodeActive = v
	}
	if v, ok := m["cpu_pct"].(float64); ok {
		info.CPUPct = v
	}
	if v, ok := m["ram_pct"].(float64); ok {
		info.RAMPct = v
	}
	if v, ok := m["native_services"].([]map[string]any); ok {
		info.NativeServices = v
	}
	return info
}

// InvalidateServicesCache clears the cached service list and system stats.
func InvalidateServicesCache() {
	servicesMu.Lock()
	servicesCache = nil
	servicesCacheTime = time.Time{}
	servicesMu.Unlock()

	sysinfoMu.Lock()
	sysinfoCache = nil
	sysinfoCacheTime = time.Time{}
	sysinfoMu.Unlock()
}

// GetManagedServices queries the native service manager for matching services.
func GetManagedServices(serviceFilter string) []map[string]any {
	if serviceFilter == "" {
		serviceFilter = "agentctrl"
	}

	servicesMu.Lock()
	if servicesCache != nil && time.Since(servicesCacheTime) < servicesTTL {
		c := servicesCache
		servicesMu.Unlock()
		return c
	}
	servicesMu.Unlock()

	var parsed []map[string]any

	switch runtime.GOOS {
	case "darwin":
		parsed = getLaunchdServices(serviceFilter)
	case "linux":
		parsed = getSystemdServices(serviceFilter)
	case "windows":
		parsed = getSchtasksServices(serviceFilter)
	}

	servicesMu.Lock()
	servicesCache = parsed
	servicesCacheTime = time.Now()
	c := servicesCache
	servicesMu.Unlock()
	return c
}

func getLaunchdServices(filter string) []map[string]any {
	out, err := exec.Command("launchctl", "list").Output()
	if err != nil {
		return nil
	}
	var parsed []map[string]any
	sc := bufio.NewScanner(bytes.NewReader(out))
	for sc.Scan() {
		line := strings.TrimSpace(sc.Text())
		if line == "" {
			continue
		}
		parts := strings.Fields(line)
		if len(parts) >= 3 {
			name := parts[2]
			if !strings.Contains(name, filter) {
				continue
			}
			parsed = append(parsed, map[string]any{
				"pid":    parts[0],
				"status": parts[1],
				"name":   name,
			})
		}
	}
	return parsed
}

func getSystemdServices(filter string) []map[string]any {
	out, err := exec.Command("systemctl", "--user", "list-units", filter+"*", "--all", "--no-legend").Output()
	if err != nil {
		return nil
	}
	var parsed []map[string]any
	sc := bufio.NewScanner(bytes.NewReader(out))
	for sc.Scan() {
		line := strings.TrimSpace(sc.Text())
		if line == "" {
			continue
		}
		parts := strings.Fields(line)
		if len(parts) >= 4 {
			unit := parts[0]
			nameRaw := strings.Replace(strings.Replace(unit, ".service", "", 1), ".timer", "", 1)
			name := strings.Replace(nameRaw, "agentctrl-", "com.agentctrl.", 1)
			active := parts[2]
			sub := parts[3]
			pid := "-"
			if active == "active" && sub == "running" {
				showOut, err := exec.Command("systemctl", "--user", "show", unit, "--property=MainPID").Output()
				if err == nil {
					for _, line2 := range strings.Split(string(showOut), "\n") {
						if strings.HasPrefix(line2, "MainPID=") {
							pidVal := strings.TrimPrefix(line2, "MainPID=")
							pidVal = strings.TrimSpace(pidVal)
							if pidVal != "" && pidVal != "0" {
								pid = pidVal
							}
						}
					}
				}
			}
			parsed = append(parsed, map[string]any{
				"pid":    pid,
				"status": sub,
				"name":   name,
			})
		}
	}
	return parsed
}

func getSchtasksServices(filter string) []map[string]any {
	out, err := exec.Command("schtasks", "/query", "/fo", "csv", "/nh").Output()
	if err != nil {
		return nil
	}
	var parsed []map[string]any
	sc := bufio.NewScanner(bytes.NewReader(out))
	for sc.Scan() {
		line := strings.TrimSpace(sc.Text())
		if line == "" {
			continue
		}
		// CSV parsing
		parts := strings.Split(line, `","`)
		if len(parts) < 3 {
			continue
		}
		taskPath := strings.Trim(parts[0], `"`)
		taskName := strings.TrimLeft(taskPath, `\`)
		if !strings.Contains(taskName, "AgentCtrl_") && !strings.Contains(taskName, "com.agentctrl.") {
			continue
		}
		agentID := strings.Replace(strings.Replace(taskName, "AgentCtrl_", "", 1), "com.agentctrl.", "", 1)
		name := "com.agentctrl." + agentID
		status := strings.Trim(parts[2], `"`)
		pid := "-"
		if strings.EqualFold(status, "Running") {
			pid = "1"
		}
		parsed = append(parsed, map[string]any{
			"pid":    pid,
			"status": status,
			"name":   name,
		})
	}
	return parsed
}

// SystemInfo holds system monitoring data.
type SystemInfo struct {
	Processes      []map[string]any `json:"processes"`
	OpenCodeActive bool             `json:"opencode_active"`
	CPUPct         float64          `json:"cpu_pct"`
	RAMPct         float64          `json:"ram_pct"`
	NativeServices []map[string]any `json:"native_services"`
	Error          string           `json:"error,omitempty"`
}

// GetSystemInfo gathers Agent Control related process info for monitoring.
func GetSystemInfo(serviceFilter string, projectRoot string) SystemInfo {
	if serviceFilter == "" {
		serviceFilter = "agentctrl"
	}

	sysinfoMu.Lock()
	if sysinfoCache != nil && time.Since(sysinfoCacheTime) < sysinfoTTL {
		c := sysinfoCache
		sysinfoMu.Unlock()
		return systemInfoFromMap(c)
	}
	sysinfoMu.Unlock()

	info := SystemInfo{
		NativeServices: GetManagedServices(serviceFilter),
	}

	switch runtime.GOOS {
	case "darwin", "linux":
		info = collectPSInfo(info, serviceFilter, projectRoot)
	case "windows":
		info = collectTasklistInfo(info, serviceFilter, projectRoot)
	}

	sysinfoMu.Lock()
	sysinfoCache = map[string]any{
		"processes":       info.Processes,
		"opencode_active": info.OpenCodeActive,
		"cpu_pct":         info.CPUPct,
		"ram_pct":         info.RAMPct,
		"native_services": info.NativeServices,
	}
	sysinfoCacheTime = time.Now()
	sysinfoMu.Unlock()
	return info
}

func collectPSInfo(info SystemInfo, serviceFilter, projectRoot string) SystemInfo {
	out, err := exec.Command("ps", "aux").Output()
	if err != nil {
		info.Error = err.Error()
		return info
	}

	relatedMarkers := []string{"agent-ctrl", "agent-runner", "agent-office", "com.agentctrl."}
	cliTools := []string{"codex", "opencode", "claude", "gemini", "copilot"}
	projectHint := strings.ToLower(projectRoot)

	var processes []map[string]any
	sc := bufio.NewScanner(bytes.NewReader(out))
	for sc.Scan() {
		line := sc.Text()
		parts := strings.Fields(line)
		if len(parts) < 11 {
			continue
		}
		cmdFull := strings.Join(parts[10:], " ")
		cmdLow := strings.ToLower(cmdFull)

		isRelated := false
		for _, m := range relatedMarkers {
			if strings.Contains(cmdLow, m) {
				isRelated = true
				break
			}
		}
		if !isRelated && projectHint != "" && strings.Contains(cmdLow, projectHint) {
			isRelated = true
		}
		if !isRelated {
			continue
		}

		// Skip grep and ps itself
		if strings.Contains(cmdLow, "grep") || strings.Contains(cmdLow, "ps aux") {
			continue
		}

		cpu, _ := strconv.ParseFloat(parts[2], 64)
		mem, _ := strconv.ParseFloat(parts[3], 64)

		processes = append(processes, map[string]any{
			"cmd": cmdFull,
			"cpu": cpu,
			"mem": mem,
			"pid": parts[1],
		})

		for _, k := range cliTools {
			if strings.Contains(cmdLow, k) {
				info.OpenCodeActive = true
				break
			}
		}
	}

	// Sort by CPU descending, take top 10
	for i := 0; i < len(processes); i++ {
		for j := i + 1; j < len(processes); j++ {
			ci, _ := processes[i]["cpu"].(float64)
			cj, _ := processes[j]["cpu"].(float64)
			if cj > ci {
				processes[i], processes[j] = processes[j], processes[i]
			}
		}
	}
	if len(processes) > 10 {
		processes = processes[:10]
	}

	var totalCPU, totalRAM float64
	for _, p := range processes {
		if c, ok := p["cpu"].(float64); ok {
			totalCPU += c
		}
		if m, ok := p["mem"].(float64); ok {
			totalRAM += m
		}
	}
	if totalCPU > 99 {
		totalCPU = 99
	}
	if totalRAM > 99 {
		totalRAM = 99
	}
	info.Processes = processes
	info.CPUPct = totalCPU
	info.RAMPct = totalRAM
	return info
}

func collectTasklistInfo(info SystemInfo, serviceFilter, projectRoot string) SystemInfo {
	out, err := exec.Command("tasklist", "/FO", "CSV", "/NH").Output()
	if err != nil {
		info.Error = err.Error()
		return info
	}
	_ = serviceFilter
	_ = projectRoot

	var processes []map[string]any
	sc := bufio.NewScanner(bytes.NewReader(out))
	for sc.Scan() {
		line := strings.TrimSpace(sc.Text())
		if line == "" {
			continue
		}
		parts := strings.Split(line, `","`)
		if len(parts) < 5 {
			continue
		}
		name := strings.Trim(parts[0], `"`)
		pid := strings.Trim(parts[1], `"`)
		memStr := strings.Trim(parts[4], `"`)
		memStr = strings.ReplaceAll(memStr, ",", "")
		memStr = strings.ReplaceAll(memStr, " K", "")

		memKB, _ := strconv.ParseFloat(memStr, 64)
		memMB := memKB / 1024

		cmdLow := strings.ToLower(name)
		relatedMarkers := []string{"agent-ctrl", "agent-runner", "agent-office", "com.agentctrl.", "codex", "opencode", "claude", "gemini", "copilot"}
		isRelated := false
		for _, m := range relatedMarkers {
			if strings.Contains(cmdLow, m) {
				isRelated = true
				break
			}
		}
		if !isRelated {
			continue
		}
		if strings.Contains(cmdLow, "codex") || strings.Contains(cmdLow, "opencode") ||
			strings.Contains(cmdLow, "claude") || strings.Contains(cmdLow, "gemini") ||
			strings.Contains(cmdLow, "copilot") {
			info.OpenCodeActive = true
		}
		processes = append(processes, map[string]any{
			"cmd": name,
			"cpu": float64(0),
			"mem": memMB,
			"pid": pid,
		})
	}

	// Sort by mem descending
	for i := 0; i < len(processes); i++ {
		for j := i + 1; j < len(processes); j++ {
			mi, _ := processes[i]["mem"].(float64)
			mj, _ := processes[j]["mem"].(float64)
			if mj > mi {
				processes[i], processes[j] = processes[j], processes[i]
			}
		}
	}
	if len(processes) > 10 {
		processes = processes[:10]
	}

	var totalRAM float64
	for _, p := range processes {
		if m, ok := p["mem"].(float64); ok {
			totalRAM += m
		}
	}
	info.Processes = processes
	info.RAMPct = totalRAM / 1024
	if info.RAMPct > 99 {
		info.RAMPct = 99
	}
	return info
}
