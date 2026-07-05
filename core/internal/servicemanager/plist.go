package servicemanager

import (
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"

	"github.com/serifcolakel/agent-control/core/internal/config"
)

// RenderPlist generates a launchd plist, systemd unit, or Windows task XML
// depending on the current platform.
func RenderPlist(cfg *config.AgentConfig) string {
	switch runtime.GOOS {
	case "linux":
		return renderSystemdService(cfg)
	case "windows":
		return renderWindowsTaskXML(cfg)
	default:
		return renderLaunchdPlist(cfg)
	}
}

// RenderSystemdTimer generates a systemd timer unit for cron/job modes.
func RenderSystemdTimer(cfg *config.AgentConfig) string {
	mode := cfg.LaunchdMode()
	var triggerBlock string
	if mode == "cron" {
		triggerBlock = fmt.Sprintf("OnCalendar=%s", cronToSystemd(cfg.CronExpression()))
	} else if mode == "job" {
		interval := cfg.StartInterval()
		triggerBlock = fmt.Sprintf("OnUnitActiveSec=%d\nOnBootSec=10", interval)
	} else {
		triggerBlock = "OnUnitActiveSec=60\nOnBootSec=10"
	}

	return fmt.Sprintf(`[Unit]
Description=Agent Control Timer - %s

[Timer]
%s
Unit=agentctrl-%s.service

[Install]
WantedBy=timers.target
`, cfg.Role, triggerBlock, cfg.ID)
}

// RenderWindowsTaskXML generates Windows Scheduled Task XML.
func renderWindowsTaskXML(cfg *config.AgentConfig) string {
	projectRoot := detectProjectRoot()
	pythonBin := cfg.PythonBin()
	runnerPath := cfg.RunnerPath()
	workingDir := cfg.WorkingDir()
	mode := cfg.LaunchdMode()
	isOneshot := mode == "cron" || mode == "job"
	onceArg := ""
	if isOneshot {
		onceArg = " --once"
	}

	logOut := strings.Replace(cfg.LogPath(), ".log", ".out.log", 1)
	logErr := strings.Replace(cfg.LogPath(), ".log", ".err.log", 1)
	_ = projectRoot

	execArgs := fmt.Sprintf(`/c "%s %s --agent %s%s >> %s 2>> %s"`,
		pythonBin, runnerPath, cfg.ID, onceArg, logOut, logErr)

	var triggersBlock string
	if mode == "job" {
		interval := cfg.StartInterval()
		triggersBlock = fmt.Sprintf(`    <LogonTrigger>
      <Enabled>true</Enabled>
      <Repetition>
        <Interval>PT%dS</Interval>
        <StopAtDurationEnd>false</StopAtDurationEnd>
      </Repetition>
    </LogonTrigger>`, interval)
	} else if mode == "cron" {
		intervalMins := 5
		parts := strings.Fields(cfg.CronExpression())
		if len(parts) == 5 && strings.HasPrefix(parts[0], "*/") {
			if v, err := strconv.Atoi(parts[0][2:]); err == nil {
				intervalMins = v
			}
		}
		triggersBlock = fmt.Sprintf(`    <LogonTrigger>
      <Enabled>true</Enabled>
      <Repetition>
        <Interval>PT%dM</Interval>
        <StopAtDurationEnd>false</StopAtDurationEnd>
      </Repetition>
    </LogonTrigger>`, intervalMins)
	} else {
		triggersBlock = `    <LogonTrigger>
      <Enabled>true</Enabled>
    </LogonTrigger>`
	}

	return fmt.Sprintf(`<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo>
    <Description>Agent Control - %s</Description>
  </RegistrationInfo>
  <Triggers>
%s
  </Triggers>
  <Principals>
    <Principal id="Author">
      <LogonType>InteractiveToken</LogonType>
      <RunLevel>LeastPrivilege</RunLevel>
    </Principal>
  </Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <AllowHardTerminate>true</AllowHardTerminate>
    <StartWhenAvailable>true</StartWhenAvailable>
    <RunOnlyIfNetworkAvailable>false</RunOnlyIfNetworkAvailable>
    <IdleSettings>
      <StopOnIdleEnd>false</StopOnIdleEnd>
      <RestartOnIdle>false</RestartOnIdle>
    </IdleSettings>
    <AllowStartOnDemand>true</AllowStartOnDemand>
    <Enabled>true</Enabled>
    <Hidden>false</Hidden>
    <RunOnlyIfIdle>false</RunOnlyIfIdle>
    <WakeToRun>false</WakeToRun>
    <ExecutionTimeLimit>PT0S</ExecutionTimeLimit>
    <Priority>7</Priority>
  </Settings>
  <Actions Context="Author">
    <Exec>
      <Command>cmd.exe</Command>
      <Arguments>%s</Arguments>
      <WorkingDirectory>%s</WorkingDirectory>
    </Exec>
  </Actions>
</Task>`, cfg.Role, triggersBlock, execArgs, workingDir)
}

// renderSystemdService generates a systemd service unit.
func renderSystemdService(cfg *config.AgentConfig) string {
	pythonBin := cfg.PythonBin()
	runnerPath := cfg.RunnerPath()
	workingDir := cfg.WorkingDir()

	logOut := strings.Replace(cfg.LogPath(), ".log", ".out.log", 1)
	logErr := strings.Replace(cfg.LogPath(), ".log", ".err.log", 1)
	os.MkdirAll(filepath.Dir(logOut), 0755)
	os.MkdirAll(filepath.Dir(logErr), 0755)

	mode := cfg.LaunchdMode()
	isOneshot := mode == "cron" || mode == "job"
	serviceType := "oneshot"
	if isOneshot {
		serviceType = "oneshot"
	} else {
		serviceType = "simple"
	}
	onceArg := ""
	if isOneshot {
		onceArg = " --once"
	}

	restartBlock := ""
	if !isOneshot {
		restartBlock = "Restart=always\nRestartSec=10"
	}

	execStart := fmt.Sprintf("/bin/sh -c 'exec %s %s --agent %s%s >> %s 2>> %s'",
		pythonBin, runnerPath, cfg.ID, onceArg, logOut, logErr)

	envLines := renderSystemdEnv(cfg)

	return fmt.Sprintf(`[Unit]
Description=Agent Control Service - %s
After=network.target

[Service]
Type=%s
WorkingDirectory=%s
ExecStart=%s
%s
%s

[Install]
WantedBy=default.target
`, cfg.Role, serviceType, workingDir, execStart, restartBlock, envLines)
}

func renderSystemdEnv(cfg *config.AgentConfig) string {
	env := map[string]string{
		"PYTHONUNBUFFERED": "1",
		"AGENT_ID":         cfg.ID,
	}
	if rt, ok := cfg.Runtime["env"].(map[string]any); ok {
		for k, v := range rt {
			env[k] = fmt.Sprint(v)
		}
	}
	var lines []string
	for k, v := range env {
		lines = append(lines, fmt.Sprintf(`Environment="%s=%s"`, k, v))
	}
	return strings.Join(lines, "\n")
}

// renderLaunchdPlist generates a macOS launchd plist.
func renderLaunchdPlist(cfg *config.AgentConfig) string {
	runnerPath := cfg.RunnerPath()
	workingDir := cfg.WorkingDir()
	label := cfg.LaunchdLabel()

	isGo := false
	if rt, ok := cfg.Runtime["type"].(string); ok && rt == "golang" {
		isGo = true
	}

	logOut := strings.Replace(cfg.LogPath(), ".log", ".out.log", 1)
	logErr := strings.Replace(cfg.LogPath(), ".log", ".err.log", 1)
	os.MkdirAll(filepath.Dir(logOut), 0755)
	os.MkdirAll(filepath.Dir(logErr), 0755)

	keepAlive := true
	if ka, ok := cfg.Launchd["keep_alive"]; ok {
		keepAlive = fmt.Sprint(ka) == "true"
	}
	var keepAliveDict string
	if keepAlive {
		keepAliveDict = "<true/>"
	} else {
		keepAliveDict = "<false/>"
	}

	mode := cfg.LaunchdMode()
	scheduleBlock := ""
	if mode == "cron" {
		if cronBlock := parseCron(cfg.CronExpression()); cronBlock != "" {
			scheduleBlock = fmt.Sprintf("\n    %s\n", cronBlock)
		}
	} else if mode == "job" {
		if interval := cfg.StartInterval(); interval > 0 {
			scheduleBlock = fmt.Sprintf(`
    <key>StartInterval</key>
    <integer>%d</integer>
`, interval)
		}
	} else {
		throttle := cfg.StartIntervalSeconds
		if throttle <= 0 {
			throttle = 60
		}
		scheduleBlock = fmt.Sprintf(`
    <key>KeepAlive</key>
    %s

    <key>ThrottleInterval</key>
    <integer>%d</integer>
`, keepAliveDict, throttle)
	}

	envLines := renderPlistEnv(cfg)

	var progArgs string
	if isGo {
		// Go binary: just the binary path + flags
		progArgs = fmt.Sprintf(`        <string>%s</string>
        <string>--agent</string>
        <string>%s</string>`, runnerPath, cfg.ID)
	} else {
		progArgs = fmt.Sprintf(`        <string>%s</string>
        <string>%s</string>
        <string>--agent</string>
        <string>%s</string>`, cfg.PythonBin(), runnerPath, cfg.ID)
	}

	return fmt.Sprintf(`<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN"
  "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key>
    <string>%s</string>

    <key>ProgramArguments</key>
    <array>
%s
    </array>

    <key>WorkingDirectory</key>
    <string>%s</string>

    <key>RunAtLoad</key>
    <true/>
%s
    <key>ProcessType</key>
    <string>Background</string>

    <key>EnvironmentVariables</key>
    <dict>
%s
    </dict>

    <key>StandardOutPath</key>
    <string>%s</string>

    <key>StandardErrorPath</key>
    <string>%s</string>

    <key>ExitTimeOut</key>
    <integer>30</integer>
</dict>
</plist>`, label, progArgs, workingDir, scheduleBlock, envLines, logOut, logErr)
}

func renderPlistEnv(cfg *config.AgentConfig) string {
	env := map[string]string{
		"PYTHONUNBUFFERED": "1",
		"AGENT_ID":         cfg.ID,
	}
	if rt, ok := cfg.Runtime["env"].(map[string]any); ok {
		for k, v := range rt {
			env[k] = fmt.Sprint(v)
		}
	}
	var lines []string
	for k, v := range env {
		lines = append(lines, fmt.Sprintf("        <key>%s</key>\n        <string>%s</string>", k, v))
	}
	return strings.Join(lines, "\n")
}

// parseCron converts a 5-field cron expression to plist StartCalendarInterval.
func parseCron(cronExpr string) string {
	parts := strings.Fields(strings.TrimSpace(cronExpr))
	if len(parts) != 5 {
		return ""
	}

	expand := func(val string, maxVal int, offset int) []int {
		if val == "*" {
			return nil
		}
		if strings.HasPrefix(val, "*/") {
			step, _ := strconv.Atoi(val[2:])
			if step <= 0 {
				return nil
			}
			var result []int
			for i := offset; i < maxVal; i += step {
				result = append(result, i)
			}
			return result
		}
		if strings.Contains(val, ",") {
			var result []int
			for _, v := range strings.Split(val, ",") {
				n, _ := strconv.Atoi(strings.TrimSpace(v))
				result = append(result, n)
			}
			return result
		}
		n, _ := strconv.Atoi(val)
		return []int{n}
	}

	mins := expand(parts[0], 60, 0)
	hours := expand(parts[1], 24, 0)
	days := expand(parts[2], 32, 1)
	months := expand(parts[3], 13, 1)
	weekdays := expand(parts[4], 8, 0)

	if mins == nil && hours == nil && days == nil && months == nil && weekdays == nil {
		return ""
	}

	// Generate the cartesian product of all specified values
	type calDict struct {
		minute, hour, day, month, weekday *int
	}

	mkPtr := func(v int) *int { return &v }

	var dicts []calDict
	for _, m := range orNil(mins, -1) {
		for _, h := range orNil(hours, -1) {
			for _, d := range orNil(days, -1) {
				for _, mo := range orNil(months, -1) {
					for _, w := range orNil(weekdays, -1) {
						if m == -1 && h == -1 && d == -1 && mo == -1 && w == -1 {
							continue
						}
						var cd calDict
						if m != -1 {
							cd.minute = mkPtr(m)
						}
						if h != -1 {
							cd.hour = mkPtr(h)
						}
						if d != -1 {
							cd.day = mkPtr(d)
						}
						if mo != -1 {
							cd.month = mkPtr(mo)
						}
						if w != -1 {
							cd.weekday = mkPtr(w)
						}
						dicts = append(dicts, cd)
					}
				}
			}
		}
	}

	if len(dicts) == 0 {
		return ""
	}

	var xmlDicts []string
	for _, d := range dicts {
		var inner string
		if d.minute != nil {
			inner += fmt.Sprintf("<key>Minute</key><integer>%d</integer>", *d.minute)
		}
		if d.hour != nil {
			inner += fmt.Sprintf("<key>Hour</key><integer>%d</integer>", *d.hour)
		}
		if d.day != nil {
			inner += fmt.Sprintf("<key>Day</key><integer>%d</integer>", *d.day)
		}
		if d.month != nil {
			inner += fmt.Sprintf("<key>Month</key><integer>%d</integer>", *d.month)
		}
		if d.weekday != nil {
			inner += fmt.Sprintf("<key>Weekday</key><integer>%d</integer>", *d.weekday)
		}
		xmlDicts = append(xmlDicts, "<dict>"+inner+"</dict>")
	}

	if len(xmlDicts) == 1 {
		return fmt.Sprintf("<key>StartCalendarInterval</key>\n    %s", xmlDicts[0])
	}
	inner := strings.Join(xmlDicts, "\n        ")
	return fmt.Sprintf("<key>StartCalendarInterval</key>\n    <array>\n        %s\n    </array>", inner)
}

func orNil(vals []int, fallback int) []int {
	if vals == nil {
		return []int{fallback}
	}
	return vals
}

// cronToSystemd converts a cron expression to a systemd calendar spec.
func cronToSystemd(cronExpr string) string {
	parts := strings.Fields(strings.TrimSpace(cronExpr))
	if len(parts) != 5 {
		return "*-*-* *:00/5:00"
	}
	m, h, dom, mon, dow := parts[0], parts[1], parts[2], parts[3], parts[4]

	parseField := func(f, def string) string {
		if f == "*" {
			return def
		}
		if strings.HasPrefix(f, "*/") {
			return "0/" + f[2:]
		}
		return f
	}
	minVal := parseField(m, "00")
	hourVal := parseField(h, "*")
	domVal := parseField(dom, "*")
	monVal := parseField(mon, "*")

	dowMap := map[string]string{
		"0": "Sun", "1": "Mon", "2": "Tue", "3": "Wed", "4": "Thu", "5": "Fri", "6": "Sat", "7": "Sun",
	}
	dowVal := dowMap[dow]
	if dowVal != "" {
		return fmt.Sprintf("%s *-%s-%s %s:%s:00", dowVal, monVal, domVal, hourVal, minVal)
	}
	return fmt.Sprintf("*-%s-%s %s:%s:00", monVal, domVal, hourVal, minVal)
}

func detectProjectRoot() string {
	if cwd, err := os.Getwd(); err == nil {
		return cwd
	}
	return "."
}
