/* ╔══════════════════════════════════════════════════╗
       ║      AGENT CONTROL MISSION v0.1                  ║
       ║   The Neon Terminal · Cyber-Bureaucrat Edition   ║
       ╚══════════════════════════════════════════════════╝ */

const LOCALES = {
	en: {
		control_plane: "CONTROL PLANE",
		configure: "CONFIGURE",
		prompt_editor: "PROMPT EDITOR",
		git_projects: "GIT PROJECTS",
		reset: "RESET",
		left_panel: "LEFT PANEL",
		right_panel: "RIGHT PANEL",
		console_menu: "CONSOLE MENU ▾",
		system_monitor: "System Monitor",
		agent_processes: "Agent Processes",
		scanning_processes: "Scanning processes...",
		native_services: "Native Services",
		monitoring_launchctl: "Monitoring launchctl...",
		sessions: "Sessions",
		simulation: "Simulation",
		events_30: "30 events",
		time_1m_ago: "1m ago",
		git_status: "Git Status",
		cli_tools: "CLI Tools",
		checking_clis: "Checking installed CLIs...",
		installing: "Installing...",
		utc_time: "UTC TIME",
		sys_active: "SYS_ACTIVE",
		break_zone: "BREAK ZONE",
		event_log: "Event Log",
		filter_all: "ALL",
		filter_pre: "PRE",
		filter_post: "POST",
		filter_agent: "AGENT",
		filter_placeholder: "🔍 filter logs...",
		agent_state: "Agent State",
		active: "ACTIVE",
		active_lc: "active",
		working: "WORKING",
		blocked: "BLOCKED",
		idle: "IDLE",
		offline: "OFFLINE",
		tasks_completed: "Tasks Completed",
		current_status: "Current Status",
		health_label: "HEALTH",
		optimal: "OPTIMAL",
		active_label: "ACTIVE",
		working_label: "WORKING",
		blocked_label: "BLOCKED",
		events_label: "EVENTS",
		threat_label: "THREAT",
		minimal: "MINIMAL",
		contact_label: "CONTACT",
		node_state: "Node State",
		halted: "HALTED",
		in_progress: "IN PROGRESS",
		completed: "COMPLETED",
		loading: "Loading...",
		error: "Error",
		no_history_logged: "No operation history logged.",
		close: "CLOSE",
		save: "SAVE",
		duplicate: "DUPLICATE",
		delete: "DELETE",
		refresh: "REFRESH",
		new_btn: "NEW",
		docs_btn: "DOCS",
		editor_btn: "EDITOR",
		browse_btn: "BROWSE",
		apply_btn: "APPLY",
		clone_btn: "CLONE PROJECT",
		clone_sync_btn: "Clone / Sync Branch",
		ready: "Ready",
		op_log_seq: "OPERATION_LOG_SEQUENCE",
		live_feed: "LIVE_TERMINAL_FEED",
		run_history: "RUN_HISTORY",
		close_dossier: "CLOSE DOSSIER",
		actions_btn: "ACTIONS ▾",
		edit_agent: "EDIT AGENT",
		run_once: "RUN ONCE",
		clear_cooldown: "CLEAR COOLDOWN",
		halt_node: "HALT NODE",
		clear_runtime: "CLEAR RUNTIME",
		install: "INSTALL",
		uninstall: "UNINSTALL",
		test_provider: "TEST PROVIDER",
		preview_tasks: "PREVIEW TASKS",
		reboot_agent: "REBOOT AGENT",
		standby: "STANDBY",
		done: "done",
		lock_ok: "LOCK_OK",
		unsecured: "UNSECURED",
		awaiting_directive: "Awaiting directive",
		limit_blocked_warning: "⚠️ Rate Limit Warning — agent usage limits reached.",
		active_node: "ACTIVE NODE",
		tasks_done: "tasks done",
		confirm_duplicate: "Are you sure you want to duplicate this agent?",
		confirm_delete_agent: "Are you sure you want to delete this agent?",
		confirm_sync_project: "Sync project by pulling latest changes from remote?",
		confirm_delete_project:
			"Are you sure you want to delete this project? This will permanently delete the folder from disk!",
		// Tooltips
		tip_control_plane:
			"Manage agent definition, provider, task source and prompt settings.",
		tip_configure: "Open runtime settings, secrets and inspector areas.",
		tip_prompt_editor:
			"Manage prompt files, suggestion pool and AI improvement loop.",
		tip_git_projects: "Manage Git projects in the workspace folder.",
		tip_run_without_tasks:
			"If active, the agent runs prompt-only cycle even if the tracker has no tasks. Requires prompt instruction field to be set. Agent specific.",
		tip_prompt_file: "Path to prompt file for selected agent.",
		tip_agent_docs: "Agent documentation file path.",
		tip_variable_resolution:
			"Variables are resolved from agent runtime.env → secrets → settings → os.environ at runtime.",
		tip_runtime_settings:
			"Configure runtime environment variables and settings.",
		tip_secrets: "Manage API keys and sensitive credentials.",
		tip_inspector: "Inspect runtime process details and diagnostics.",
		// Modal titles
		title_control_plane: "AGENT CONTROL PLANE",
		title_configure: "CONFIGURATION & RUNTIME SETTINGS",
		title_secrets: "SYSTEM SECRETS",
		title_inspector: "RUNTIME PROCESS INSPECTOR",
		title_launchd: "LAUNCHD SERVICES DISPATCHER",
		title_import: "IMPORT REGISTRY",
		title_prompt_editor: "PROMPT EDITOR",
		title_git_projects: "GIT PROJECTS MANAGEMENT",
		title_folder: "WORKSPACE DIRECTORY BROWSER",
		title_preview: "ACTIVE TASK PREVIEW",
		title_clone_register: "Clone & Register Repository",
		title_your_github_repos: "Your GitHub Repositories",
		title_existing_prompts: "Existing Prompts",
		title_suggestions: "Suggestions",
		title_variable_resolution: "Variable Resolution",
		title_rendered_preview: "Rendered Preview",
		title_inspector_label: "Runtime Inspector",
		title_secrets_label: "Secrets",
		title_registered_projects: "Registered Projects",
		// Fields
		field_id: "ID",
		field_role: "Role",
		field_provider: "Provider",
		field_cli_tool: "CLI Tool",
		field_cli_path: "CLI Binary Path",
		field_cli_cmd: "CLI Command",
		field_model: "Model",
		field_timeout: "Timeout (sec)",
		tip_timeout: "Maximum seconds a provider run is allowed before timing out. Default 1200 (20 min).",
		cli_tools_config: "CLI Tools Configuration",
		field_default_command: "Default Command",
		field_models_command: "Models Command",
		field_launchd_mode: "Launchd Mode",
		field_interval: "Interval (sec)",
		field_cron: "Cron Expression",
		field_prefix: "Launchd Label Prefix",
		field_working_dir: "Working Dir",
		field_git_sync: "Git Repository Sync",
		field_git_url: "Git Repo URL",
		field_branch: "Branch",
		field_workspace_folder: "Workspace Folder",
		field_target_dir: "Target Directory",
		field_task_source: "Task Source",
		field_task_folder: "Task Source Folder",
		field_python_bin: "Python Bin",
		field_runner_path: "Runner Path",
		field_run_without_tasks: "Run Without Tasks",
		field_autonomous_cycle: "Autonomous prompt cycle",
		field_prompt_file: "Prompt File",
		field_agent_docs: "Agent Docs (AGENTS.md)",
		field_prompt_instruction: "Prompt Instruction",
		field_skills: "Skills",
		placeholder_prompt: "Prompt summary...",
		placeholder_docs: "AGENTS.md content...",
		msg_suggestions_help:
			"Select a suggestion, edit text, save, or improve with AI.",
		msg_loading_skills: "Loading skills...",
		msg_prompt_file_required: "{prompt_file} required in CLI command.",
		msg_runtime_settings_desc:
			"Manage environment variables for agent runtime.",
		msg_github_browse_tip: "Browse and select from your GitHub repositories.",
		msg_select_prompt_load: "Select a prompt to load into the editor.",
		msg_no_variables: "No variables detected in the current prompt.",
		msg_skills_hint:
			"Discovered from $CWD/.agents/skills, $REPO_ROOT/.agents/skills, and ~/.agents/skills.",
		save_item_btn: "SAVE ITEM",
		delete_item_btn: "DELETE ITEM",
		field_suggestion_name: "Suggestion Name",
		field_or_model: "OpenRouter Model",
		msg_or_model_help: "E.g.: `openrouter/auto` or specific model.",
		field_improve_instruction: "Improve Instruction",
		msg_improve_instruction_help:
			"Sent as system instruction in AI improvement call.",
		runtime_settings: "Runtime Settings",
		editor_label: "Editor",
		var_preview_btn: "VAR PREVIEW",
		option_choose_repo: "Choose a repository...",
		clone_register_btn: "CLONE & REGISTER",
		add_setting: "ADD SETTING",
		add_secret: "ADD SECRET",
		load: "LOAD",
		test_notify: "TEST NOTIFY",
		open_inspector: "OPEN INSPECTOR",
		no_data: "No data",
		select_btn: "SELECT",
		up_btn: "UP",
		insert_btn: "INSERT",
		replace_btn: "REPLACE",
		improve_ai_btn: "IMPROVE (AI)",
		"nav.hooks": "Hooks",
		"hooks.title": "Hook Management",
		"hooks.agent": "Agent",
		"hooks.all_agents": "All Agents",
		"hooks.add": "+ Add Hook",
	},
	tr: {
		control_plane: "KONTROL PANELİ",
		configure: "YAPILANDIR",
		prompt_editor: "PROMPT EDİTÖRÜ",
		git_projects: "GİT PROJELERİ",
		reset: "SIFIRLA",
		left_panel: "SOL PANEL",
		right_panel: "SAĞ PANEL",
		console_menu: "KONSOL MENÜSÜ ▾",
		system_monitor: "Sistem İzleyici",
		agent_processes: "Agent Süreçleri",
		scanning_processes: "Süreçler taranıyor...",
		native_services: "Yerel Servisler",
		monitoring_launchctl: "launchctl izleniyor...",
		sessions: "Oturumlar",
		simulation: "Simülasyon",
		events_30: "30 olay",
		time_1m_ago: "1dk önce",
		git_status: "Git Durumu",
		cli_tools: "CLI Araçları",
		checking_clis: "Yüklenen CLI'lar kontrol ediliyor...",
		installing: "Yükleniyor...",
		utc_time: "UTC ZAMANI",
		sys_active: "SİST_AKTİF",
		break_zone: "MOLA ALANI",
		event_log: "Olay Günlüğü",
		filter_all: "HEPSİ",
		filter_pre: "ÖNCE",
		filter_post: "SONRA",
		filter_agent: "AGENT",
		filter_placeholder: "🔍 logları filtrele...",
		agent_state: "Agent Durumu",
		active: "AKTİF",
		active_lc: "aktif",
		working: "ÇALIŞIYOR",
		blocked: "ENGELLENDİ",
		idle: "BOŞTA",
		offline: "ÇEVRİMDIŞI",
		tasks_completed: "Tamamlanan Görevler",
		current_status: "Mevcut Durum",
		health_label: "SAĞLIK",
		optimal: "OPTİMAL",
		active_label: "AKTİF",
		working_label: "ÇALIŞIYOR",
		blocked_label: "ENGELLİ",
		events_label: "OLAYLAR",
		threat_label: "TEHDİT",
		minimal: "MİNİMAL",
		contact_label: "İLETİŞİM",
		node_state: "Düğüm Durumu",
		halted: "DURDURULDU",
		in_progress: "DEVAM EDİYOR",
		completed: "TAMAMLANDI",
		loading: "Yükleniyor...",
		error: "Hata",
		no_history_logged: "İşlem geçmişi kaydedilmedi.",
		close: "KAPAT",
		save: "KAYDET",
		duplicate: "KOPYALA",
		delete: "SİL",
		refresh: "YENİLE",
		new_btn: "YENİ",
		docs_btn: "BELGE",
		editor_btn: "EDİTÖR",
		browse_btn: "GÖZAT",
		apply_btn: "UYGULA",
		clone_btn: "PROJEYİ KLONLA",
		clone_sync_btn: "Dalı Klonla / Senkronize Et",
		ready: "Hazır",
		op_log_seq: "OPERASYON_LOG_SIRALAMASI",
		live_feed: "CANLI_TERMİNAL_AKIŞI",
		run_history: "ÇALIŞMA_GEÇMİŞİ",
		close_dossier: "DOSYAYI KAPAT",
		actions_btn: "AKSİYONLAR ▾",
		edit_agent: "AGENT DÜZENLE",
		run_once: "BİR KEZ ÇALIŞTIR",
		clear_cooldown: "COOLDOWN TEMİZLE",
		halt_node: "DÜĞÜMÜ DURDUR",
		clear_runtime: "ÇALIŞMA ALANINI SİL",
		install: "YÜKLE",
		uninstall: "KALDIR",
		test_provider: "PROVİDER TEST ET",
		preview_tasks: "GÖREV ÖNİZLEME",
		reboot_agent: "AGENT YENİDEN BAŞLAT",
		standby: "BEKLEMEDE",
		done: "bitti",
		lock_ok: "KİLİT_OK",
		unsecured: "GÜVENSİZ",
		awaiting_directive: "Talimat bekleniyor",
		limit_blocked_warning:
			"⚠️ Hız Sınırı Uyarısı — agent kullanım sınırlarına ulaşıldı.",
		active_node: "AKTİF DÜĞÜM",
		tasks_done: "görev tamamlandı",
		confirm_duplicate: "Bu agent'ı kopyalamak istediğinize emin misiniz?",
		confirm_delete_agent: "Bu agent'ı silmek istediğinize emin misiniz?",
		confirm_sync_project:
			"Uzak sunucudan güncel değişiklikleri çekerek projeyi eşitlemek istiyor musunuz?",
		confirm_delete_project:
			"Bu projeyi silmek istediğinize emin misiniz? Bu işlem klasörü diskten kalıcı olarak silecektir!",
		// Tooltips
		tip_control_plane:
			"Agent tanımı, provider, görev kaynağı ve prompt ayarlarını yönetir.",
		tip_configure: "Runtime settings, secrets ve inspector alanlarını açar.",
		tip_prompt_editor:
			"Prompt dosyalarını, suggestion havuzunu ve AI iyileştirme akışını yönetir.",
		tip_git_projects: "Genel klonlama klasöründeki Git projelerini yönetir.",
		tip_run_without_tasks:
			"Aktifse tracker görev bulamasa bile agent prompt-only cycle (otonom döngü) çalıştırır. Bunun çalışması için prompt/instruction alanı dolu olmalıdır. Agent bazlıdır.",
		tip_prompt_file: "Seçili agent için prompt dosyası yolu.",
		tip_agent_docs: "Agent dökümantasyon dosyası yolu.",
		tip_variable_resolution:
			"Değişkenler çalışma zamanında agent runtime.env → secrets → settings → os.environ içinden çözümlenir.",
		tip_runtime_settings:
			"Runtime ortam değişkenlerini ve ayarlarını yapılandırın.",
		tip_secrets: "API anahtarlarını ve hassas kimlik bilgilerini yönetin.",
		tip_inspector: "Runtime süreç detaylarını ve teşhisleri inceleyin.",
		// Modal titles
		title_control_plane: "AGENT KONTROL PANELİ",
		title_configure: "YAPILANDIRMA & RUNTIME AYARLARI",
		title_secrets: "SİSTEM SIRLARI (SECRETS)",
		title_inspector: "ÇALIŞMA ZAMANI İNCELEYİCİSİ",
		title_launchd: "LAUNCHD SERVİS YÖNETİCİSİ",
		title_import: "REGISTRY İÇE AKTAR",
		title_prompt_editor: "PROMPT EDİTÖRÜ",
		title_git_projects: "GİT PROJELERİ YÖNETİMİ",
		title_folder: "ÇALIŞMA DİZİNİ GÖZATICI",
		title_preview: "AKTİF GÖREV ÖNİZLEME",
		title_clone_register: "Depoyu Klonla & Kaydet",
		title_your_github_repos: "GitHub Depolarınız",
		title_existing_prompts: "Mevcut Promptlar",
		title_suggestions: "Öneriler",
		title_variable_resolution: "Değişken Çözümleme",
		title_rendered_preview: "İşlenmiş Önizleme",
		title_inspector_label: "Runtime Denetçisi",
		title_secrets_label: "Sırlar",
		title_registered_projects: "Kayıtlı Projeler",
		// Fields
		field_id: "ID (Kimlik)",
		field_role: "Rol (Role)",
		field_provider: "Sağlayıcı (Provider)",
		field_cli_tool: "CLI Aracı",
		field_cli_path: "CLI Dosya Yolu",
		field_cli_cmd: "CLI Komutu",
		field_model: "Model",
		field_timeout: "Zaman Aşımı (sn)",
		tip_timeout: "Provider çalıştırmasının zaman aşımına uğramadan önceki maksimum süresi. Varsayılan 1200 (20 dk).",
		cli_tools_config: "CLI Araçları Yapılandırması",
		field_default_command: "Varsayılan Komut",
		field_models_command: "Modeller Komutu",
		field_launchd_mode: "Launchd Modu",
		field_interval: "Aralık (sn)",
		field_cron: "Cron İfadesi",
		field_prefix: "Launchd Etiket Ön eki",
		field_working_dir: "Çalışma Dizini",
		field_git_sync: "Git Reposu Senkronizasyonu",
		field_git_url: "Git Repo URL'si",
		field_branch: "Dal (Branch)",
		field_workspace_folder: "Çalışma Klasörü",
		field_target_dir: "Hedef Dizin",
		field_task_source: "Görev Kaynağı",
		field_task_folder: "Görev Kaynak Klasörü",
		field_python_bin: "Python Dosya Yolu",
		field_runner_path: "Runner Dosya Yolu",
		field_run_without_tasks: "Görev Olmadan Çalıştır",
		field_autonomous_cycle: "Otonom prompt döngüsü",
		field_prompt_file: "Prompt Dosyası",
		field_agent_docs: "Agent Dokümanı (AGENTS.md)",
		field_prompt_instruction: "Prompt Talimatı",
		field_skills: "Yetenekler",
		placeholder_prompt: "Prompt özeti...",
		placeholder_docs: "AGENTS.md içeriği...",
		msg_suggestions_help:
			"Suggestion seç, metni düzenle, kaydet veya AI ile iyileştir.",
		msg_loading_skills: "Yetenekler yükleniyor...",
		msg_prompt_file_required: "{prompt_file} CLI komutunda zorunludur.",
		msg_runtime_settings_desc:
			"Agent runtime için ortam değişkenlerini yönetin.",
		msg_github_browse_tip: "GitHub depolarınıza göz atın ve seçin.",
		msg_select_prompt_load: "Düzenleyiciye yüklemek için bir prompt seçin.",
		msg_no_variables: "Mevcut promptta değişken bulunamadı.",
		msg_skills_hint:
			"$CWD/.agents/skills, $REPO_ROOT/.agents/skills ve ~/.agents/skills klasörlerinden keşfedildi.",
		save_item_btn: "ÖĞEYİ KAYDET",
		delete_item_btn: "ÖĞEYİ SİL",
		field_suggestion_name: "Öneri Adı",
		field_or_model: "OpenRouter Modeli",
		msg_or_model_help: "Örn: `openrouter/auto` veya belirli model.",
		field_improve_instruction: "İyileştirme Talimatı",
		msg_improve_instruction_help:
			"AI iyileştirme çağrısında system instruction olarak gönderilir.",
		runtime_settings: "Runtime Ayarları",
		editor_label: "Düzenleyici",
		var_preview_btn: "DEĞİŞKEN ÖNİZLEME",
		option_choose_repo: "Bir depo seçin...",
		clone_register_btn: "KLONLA & KAYDET",
		add_setting: "AYAR EKLE",
		add_secret: "SIR EKLE",
		load: "YÜKLE",
		test_notify: "BİLDİRİM TEST",
		open_inspector: "DENETÇİYİ AÇ",
		no_data: "Veri yok",
		select_btn: "SEÇ",
		up_btn: "YUKARI",
		insert_btn: "EKLE",
		replace_btn: "DEĞİŞTİR",
		improve_ai_btn: "İYİLEŞTİR (AI)",
		"nav.hooks": "Hook'lar",
		"hooks.title": "Hook Yönetimi",
		"hooks.agent": "Ajan",
		"hooks.all_agents": "Tüm Ajanlar",
		"hooks.add": "+ Hook Ekle",
	},
};

function getLocale() {
	return localStorage.getItem("ac_lang") || "en";
}

function t(key, defaultValue = "") {
	const lang = getLocale();
	return LOCALES[lang]?.[key] || defaultValue || key;
}

function updateUiTranslations() {
	document.querySelectorAll("[data-i18n]").forEach((el) => {
		const key = el.getAttribute("data-i18n");
		const translation = t(key);
		if (translation) el.textContent = translation;
	});
	document.querySelectorAll("[data-i18n-html]").forEach((el) => {
		const key = el.getAttribute("data-i18n-html");
		const translation = t(key);
		if (translation) el.innerHTML = translation;
	});
	document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
		const key = el.getAttribute("data-i18n-placeholder");
		const translation = t(key);
		if (translation) el.placeholder = translation;
	});
	document.querySelectorAll("[data-i18n-tip]").forEach((el) => {
		const key = el.getAttribute("data-i18n-tip");
		const translation = t(key);
		if (translation) el.setAttribute("data-tip", translation);
	});
	bindInfoTooltips();
}

function toggleLanguage() {
	const current = getLocale();
	const next = current === "en" ? "tr" : "en";
	setLanguage(next);
}

function setLanguage(lang) {
	localStorage.setItem("ac_lang", lang);
	const btn = document.getElementById("lang-label");
	if (btn) btn.textContent = lang.toUpperCase();
	updateUiTranslations();
	if (typeof renderAll === "function") renderAll();
	if (typeof updateDossierData === "function" && _dossierId)
		updateDossierData(_dossierId);
	if (typeof loadCtrlAgents === "function") loadCtrlAgents();

	const countEl = document.getElementById("log-count");
	const count = countEl ? countEl.textContent : "0";
	const logTitleEl = document.querySelector(".log-title");
	if (logTitleEl) {
		logTitleEl.innerHTML = `<span style="color:var(--primary)">⚡</span> ${t("event_log")} <span id="log-count" style="color:var(--on-surface-muted);font-weight:400;font-family:var(--font-mono);font-size:0.55rem">${count}</span>`;
	}
}

let agentData = [];
let activeFilter = "all";
const DESK_POSITIONS = [{ left: "8%" }, { left: "40%" }, { left: "72%" }];
let folderPickerState = {
	open: false,
	target: null,
	path: ".",
};
const PANEL_LIMITS = {
	leftMin: 260,
	leftMax: 620,
	rightMin: 260,
	rightMax: 620,
};
let promptLibrary = [];
let selectedPromptLibraryIdx = -1;
let _dossierId = null;
let _lastEditedAgentId = null;
let _testAgentId = null;
const DEFAULT_IMPROVE_INSTRUCTION =
	"Improve the following system/developer prompt for autonomous coding agents. " +
	"Keep intent unchanged, make it clearer, more testable, and robust for non-interactive execution. " +
	"Return only improved prompt text.";
const DEFAULT_PROMPT_SUGGESTIONS = [
	{
		name: "Dev - Strict Workflow",
		text: "Follow mandatory git workflow and include concrete commands run. If structured output is needed, define it explicitly in the prompt.",
	},
	{
		name: "Dev - Lint Fix",
		text: "Fix only lint errors for the task scope. Avoid formatter noise. Run lint command and report result with exact command and exit code.",
	},
	{
		name: "Dev - Bugfix Minimal",
		text: "Apply minimal fix with smallest safe diff. Keep existing architecture/patterns. Add focused tests only where behavior changed.",
	},
	{
		name: "Dev - Refactor Safe",
		text: "Refactor for duplication reduction without behavior change. Preserve public contracts and add regression checks.",
	},
	{
		name: "Reviewer - Code Review",
		text: "Review by severity first. Report only concrete issues with file references and risk impact. If no issue, say explicitly.",
	},
	{
		name: "QA - Regression Check",
		text: "List test scenarios with preconditions, steps, expected result, and edge cases. Mark untestable areas explicitly.",
	},
	{
		name: "PO - Technical Analysis",
		text: "Produce technical impact analysis in Turkish: Yapılan Değişiklikler, Etkilenen Alanlar, Riskler & Regresyon, Test Senaryoları.",
	},
	{
		name: "Git Blocker Handling",
		text: "If git/permissions block mandatory workflow, return status=blocked with exact stderr and next actionable remediation.",
	},
	{
		name: "Non-interactive CLI",
		text: "Never request interactive confirmations. Operate non-interactive and return structured output deterministically.",
	},
	{
		name: "PR Completion",
		text: "Ensure commit message follows conventional format, push branch, create PR to feature, include PR link in final summary.",
	},
];
let promptSuggestions = [...DEFAULT_PROMPT_SUGGESTIONS];
let hookList = [];

// ── CLOCK ─────────────────────────────────────────
function updateClock() {
	const now = new Date();
	const pad = (v) => String(v).padStart(2, "0");
	const timeStr = [now.getUTCHours(), now.getUTCMinutes(), now.getUTCSeconds()]
		.map(pad)
		.join(":");
	const days = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
	const months = [
		"JAN",
		"FEB",
		"MAR",
		"APR",
		"MAY",
		"JUN",
		"JUL",
		"AUG",
		"SEP",
		"OCT",
		"NOV",
		"DEC",
	];
	const dateStr = `${days[now.getUTCDay()]} · ${months[now.getUTCMonth()]} ${pad(now.getUTCDate())} · ${now.getUTCFullYear()}`;
	document.getElementById("clock-time").textContent = timeStr;
	document.getElementById("clock-date").textContent = dateStr;
	document.getElementById("footer-utc").textContent = timeStr;
}
let _clockInterval = setInterval(updateClock, 1000);
updateClock();

// ── PANEL LAYOUT (resize + collapse) ─────────────────────────
function applySavedPanelLayout() {
	const lw = parseInt(localStorage.getItem("ac_left_w") || "", 10);
	const rw = parseInt(localStorage.getItem("ac_right_w") || "", 10);
	if (Number.isFinite(lw))
		document.documentElement.style.setProperty(
			"--left-panel-w",
			`${Math.max(PANEL_LIMITS.leftMin, Math.min(PANEL_LIMITS.leftMax, lw))}px`,
		);
	if (Number.isFinite(rw))
		document.documentElement.style.setProperty(
			"--right-panel-w",
			`${Math.max(PANEL_LIMITS.rightMin, Math.min(PANEL_LIMITS.rightMax, rw))}px`,
		);
	if (localStorage.getItem("ac_left_collapsed") === "1")
		document.body.classList.add("left-collapsed");
	if (localStorage.getItem("ac_right_collapsed") === "1")
		document.body.classList.add("right-collapsed");
}
function togglePanel(side) {
	const cls = side === "left" ? "left-collapsed" : "right-collapsed";
	document.body.classList.toggle(cls);
	localStorage.setItem(
		side === "left" ? "ac_left_collapsed" : "ac_right_collapsed",
		document.body.classList.contains(cls) ? "1" : "0",
	);
}
function bindPanelResizers() {
	const left = document.getElementById("left-resizer");
	const right = document.getElementById("right-resizer");
	if (left) {
		left.addEventListener("mousedown", (e) => {
			e.preventDefault();
			const onMove = (ev) => {
				const w = Math.max(
					PANEL_LIMITS.leftMin,
					Math.min(PANEL_LIMITS.leftMax, ev.clientX),
				);
				document.documentElement.style.setProperty("--left-panel-w", `${w}px`);
				localStorage.setItem("ac_left_w", String(w));
			};
			const onUp = () => {
				window.removeEventListener("mousemove", onMove);
				window.removeEventListener("mouseup", onUp);
			};
			window.addEventListener("mousemove", onMove);
			window.addEventListener("mouseup", onUp);
		});
	}
	if (right) {
		right.addEventListener("mousedown", (e) => {
			e.preventDefault();
			const onMove = (ev) => {
				const w = Math.max(
					PANEL_LIMITS.rightMin,
					Math.min(PANEL_LIMITS.rightMax, window.innerWidth - ev.clientX),
				);
				document.documentElement.style.setProperty("--right-panel-w", `${w}px`);
				localStorage.setItem("ac_right_w", String(w));
			};
			const onUp = () => {
				window.removeEventListener("mousemove", onMove);
				window.removeEventListener("mouseup", onUp);
			};
			window.addEventListener("mousemove", onMove);
			window.addEventListener("mouseup", onUp);
		});
	}
}
applySavedPanelLayout();
bindPanelResizers();

function resetDashboard() {
	// reset filters
	activeFilter = "all";
	document
		.querySelectorAll(".filter-pill")
		.forEach((p) => p.classList.remove("active"));
	const allBtn = document.querySelector('.filter-pill[data-filter="all"]');
	if (allBtn) allBtn.classList.add("active");
	const search = document.getElementById("log-search");
	if (search) search.value = "";

	// reset panel layout
	localStorage.removeItem("ac_left_w");
	localStorage.removeItem("ac_right_w");
	localStorage.removeItem("ac_left_collapsed");
	localStorage.removeItem("ac_right_collapsed");
	document.documentElement.style.setProperty("--left-panel-w", "360px");
	document.documentElement.style.setProperty("--right-panel-w", "360px");
	document.body.classList.remove("left-collapsed", "right-collapsed");

	// refresh visuals
	applyLogFilter();
	renderAll();
	pollSysInfo();
}

// ── STATE DIFF CHECK FOR PERFORMANCE ──────────────
function hasStateChanged(prev, next) {
	if (!prev || !next) return true;
	if (prev.length !== next.length) return true;
	const prevMap = {};
	for (let i = 0; i < prev.length; i++) {
		if (prev[i]) prevMap[prev[i].id] = prev[i];
	}
	for (let i = 0; i < next.length; i++) {
		const n = next[i];
		const p = prevMap[n?.id];
		if (!p) return true;
		if (p.active !== n.active) return true;
		if (p.status !== n.status) return true;
		if (p.task_id !== n.task_id) return true;
		if (p.task !== n.task) return true;
		if (p.room !== n.room) return true;
		if (p.color !== n.color) return true;
		if (p.role !== n.role) return true;
		if ((p.history || []).length !== (n.history || []).length) return true;

		const pLogs = p.logs || [];
		const nLogs = n.logs || [];
		if (pLogs.length !== nLogs.length) return true;
		if (pLogs.length > 0 && pLogs[pLogs.length - 1] !== nLogs[nLogs.length - 1])
			return true;
	}
	return false;
}

// ── SSE — with state diff ─────────────────────────
let sse = null;
let _prevStates = {};
let _sseReconnectTimer = null;
function _dismissSseWarning() {
	const banner = document.getElementById("sse-warning");
	if (banner) {
		banner.style.display = "none";
	}
	clearTimeout(_sseReconnectTimer);
}
function _connectSSE() {
	if (sse) {
		sse.close();
		sse = null;
	}
	sse = new EventSource("/api/stream");
	sse.onopen = () => {
		_dismissSseWarning();
	};
	sse.onerror = () => {
		const banner =
			document.getElementById("sse-warning") ||
			(() => {
				const el = document.createElement("div");
				el.id = "sse-warning";
				el.style.cssText =
					"position:fixed;top:0;left:0;right:0;z-index:9999;background:rgba(244,162,97,0.9);color:#000;text-align:center;padding:6px;font-size:0.75rem;font-family:var(--font-mono)";
				el.textContent = "⚠ Live updates disconnected — data may be stale";
				document.body.prepend(el);
				return el;
			})();
		banner.style.display = "block";
		clearTimeout(_sseReconnectTimer);
		_sseReconnectTimer = setTimeout(() => {
			banner.style.display = "none";
		}, 10000);
	};
	sse.onmessage = (e) => {
		let next;
		try {
			next = JSON.parse(e.data);
		} catch (ex) {
			console.warn("SSE parse error:", ex);
			return;
		}
		const nextIds = new Set((next || []).filter(Boolean).map((a) => a.id));
		Object.keys(_prevStates).forEach((k) => {
			if (!nextIds.has(k)) delete _prevStates[k];
		});
		(next || []).filter(Boolean).forEach((a) => {
			const prev = _prevStates[a.id];
			if (prev) {
				if (!prev.active && a.active) sfx.taskStart();
				else if (prev.active && !a.active) sfx.taskDone();
				else if (prev.task_id !== a.task_id && a.task_id) sfx.statusChange();
			}
			_prevStates[a.id] = { active: a.active, task_id: a.task_id };
		});

		const changed = hasStateChanged(agentData, next);
		const prevAgent = _dossierId
			? (agentData || []).find((a) => a && a.id === _dossierId)
			: null;
		const nextAgent = _dossierId
			? (next || []).find((a) => a && a.id === _dossierId)
			: null;
		agentData = next;
		if (changed) {
			renderAll();
		}
		if (
			_dossierId &&
			(!prevAgent || !nextAgent || hasStateChanged([prevAgent], [nextAgent]))
		) {
			updateDossierData(_dossierId);
		}
	};
}
_connectSSE();

let _pageVersion = 0;
async function checkUiVersion() {
	try {
		const v = await fetch("/api/version", { cache: "no-store" }).then((r) =>
			r.json(),
		);
		const next = Number(v.version || 0);
		if (!_pageVersion) {
			_pageVersion = next;
			return;
		}
		if (next && next !== _pageVersion) {
			location.reload();
		}
	} catch (e) {
		console.warn("Version check failed", e);
	}
}
let _versionInterval = setInterval(checkUiVersion, 10000);
checkUiVersion();

function _cleanupPageResources() {
	if (sse) sse.close();
	clearInterval(_versionInterval);
	clearInterval(_clockInterval);
	clearInterval(_sysInfoInterval);
	clearTimeout(_sseReconnectTimer);
	sfx.close && sfx.close();
}
window.addEventListener("beforeunload", _cleanupPageResources);
window.addEventListener("pagehide", _cleanupPageResources);

document.addEventListener("visibilitychange", () => {
	if (document.hidden) {
		clearInterval(_clockInterval);
		clearInterval(_versionInterval);
		clearInterval(_sysInfoInterval);
		if (sse) {
			sse.close();
			sse = null;
		}
		_dismissSseWarning();
	} else {
		_clockInterval = setInterval(updateClock, 1000);
		_versionInterval = setInterval(checkUiVersion, 10000);
		_sysInfoInterval = setInterval(pollSysInfo, 15000);
		if (!sse) _connectSSE();
	}
});

const sfx = (() => {
	let ctx = null;
	function ac() {
		if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
		return ctx;
	}
	function tone(
		freq,
		type,
		start,
		duration,
		vol = 0.18,
		attack = 0.01,
		release = 0.12,
	) {
		const c = ac();
		const osc = c.createOscillator();
		const gain = c.createGain();
		osc.connect(gain);
		gain.connect(c.destination);
		osc.type = type;
		osc.frequency.value = freq;
		const t = c.currentTime + start;
		gain.gain.setValueAtTime(0, t);
		gain.gain.linearRampToValueAtTime(vol, t + attack);
		gain.gain.exponentialRampToValueAtTime(0.001, t + duration - release);
		osc.start(t);
		osc.stop(t + duration);
	}
	return {
		close() {
			if (ctx && ctx.state !== "closed") {
				try {
					ctx.suspend();
				} catch (e) {}
			}
		},
		// Task STARTS — rising 3-note chime (D-F#-A)
		taskStart() {
			tone(293.66, "sine", 0, 0.18, 0.14);
			tone(369.99, "sine", 0.1, 0.18, 0.12);
			tone(440.0, "sine", 0.2, 0.22, 0.1);
		},
		// Task DONE — descending resolution (G-E-C)
		taskDone() {
			tone(392.0, "sine", 0, 0.2, 0.15);
			tone(329.63, "sine", 0.12, 0.2, 0.12);
			tone(261.63, "triangle", 0.24, 0.32, 0.1);
		},
		// Status CHANGE — soft blip
		statusChange() {
			tone(880, "square", 0, 0.06, 0.06, 0.005, 0.04);
			tone(660, "square", 0.08, 0.08, 0.04, 0.005, 0.06);
		},
	};
})();

// Returns DiceBear Bottts avatar with status ring + dot
// glow: adds strong drop-shadow using agent color (for desk scene)
function isValidHex(c) {
	return /^#[0-9a-f]{6}$/i.test(c);
}
function agentAvatar(a, size = 64, isActive = false, glow = false) {
	if (!a)
		return (
			'<div class="avatar-wrap" style="width:' +
			size +
			"px;height:" +
			size +
			'px">N/A</div>'
		);
	const rawColor = a.color || "#81ecff";
	const color = isValidHex(rawColor) ? rawColor : "#81ecff";
	const seed = encodeURIComponent(a.id || "unknown");
	const src = `https://api.dicebear.com/9.x/bottts-neutral/svg?seed=${seed}&backgroundColor=0a1520&radius=4&size=${size}`;
	const ringClass = isActive ? "active" : "idle";
	const dotClass = isActive ? "active" : "";
	const glowStyle = glow
		? `filter:drop-shadow(0 0 14px ${color}) drop-shadow(0 0 28px ${color}55);`
		: "";
	return `<div class="avatar-wrap" style="color:${color};width:${size}px;height:${size}px;${glowStyle}">
  <img src="${src}" width="${size}" height="${size}" alt="${escapeHtml(a.id || "unknown")}"
       style="background:#0a1520;border-radius:4px;display:block">
  <div class="avatar-ring ${ringClass}"></div>
  <div class="avatar-dot ${dotClass}"></div>
</div>`;
}

// ── RENDER ALL ─────────────────────────────────────────────────
function renderAll() {
	renderDesks();
	renderCards();
	renderLog();
	const activeCount = agentData.filter((a) => a.active).length;
	document.getElementById("agent-count").textContent = activeCount;
	updateFooterStats();
	fetchCliStatus();
}

function updateFooterStats() {
	const active = agentData.filter((a) => a.active).length;
	const working = agentData.filter((a) =>
		["working", "executing"].includes((a.status || "").toLowerCase()),
	).length;
	const blocked = agentData.filter(
		(a) => (a.status || "").toLowerCase() === "blocked",
	).length;
	const events = agentData.reduce((acc, a) => acc + (a.logs || []).length, 0);
	const health = blocked > 0 ? "DEGRADED" : working > 0 ? "BUSY" : "OPTIMAL";
	const healthEl = document.getElementById("footer-health");
	const activeEl = document.getElementById("footer-active");
	const workingEl = document.getElementById("footer-working");
	const blockedEl = document.getElementById("footer-blocked");
	const eventsEl = document.getElementById("footer-events");
	if (healthEl) {
		healthEl.setAttribute("data-i18n", health.toLowerCase());
		healthEl.textContent = t(health.toLowerCase());
	}
	if (activeEl) activeEl.textContent = String(active);
	if (workingEl) workingEl.textContent = String(working);
	if (blockedEl) blockedEl.textContent = String(blocked);
	if (eventsEl) eventsEl.textContent = String(events);
}

function renderDesks() {
	const container = document.getElementById("desk-container");
	container.innerHTML = "";
	agentData.forEach((a, idx) => {
		if (!a) return;
		const isActive = a.active;
		const color = a.color || "#81ecff";
		const rgb = hexToRgb(color);
		const el = document.createElement("div");
		el.className = "desk-3d";
		if (a.id === _dossierId) {
			el.classList.add("selected");
		}
		el.style.animationDelay = `${idx * -1.7}s`;
		el.onclick = () => openDossier(a.id);

		const taskShort = escapeHtml(
			(a.task || t("awaiting_directive")).slice(0, 60),
		);
		const safeId = escapeHtml(a.id || "");
		const safeTaskId = escapeHtml(a.task_id || "");
		const taskIdHtml = a.task_id
			? `<div class="tooltip-id"><span style="opacity:0.5">&gt;_</span> ${safeTaskId}</div>`
			: "";
		const safeStatus = escapeHtml(a.status || "").toUpperCase();

		const screenLines = isActive
			? [
					`▶ ${safeId}`,
					`▸ ${t("working").toUpperCase()}`,
					safeTaskId || "SYS_OK",
				]
			: [`■ ${safeId}`, `  ${t("standby").toUpperCase()}`, "-------"];

		el.innerHTML = `
          <!-- hover tooltip: what am I working on? -->
          <div class="desk-tooltip">
            <div class="tooltip-tag">${isActive ? "■ " + t("active_node") : "□ " + t("standby").toUpperCase()} · DESK ${idx + 1}</div>
            <div class="tooltip-task">${taskShort}</div>
            ${taskIdHtml}
            <div class="tooltip-status">
              <div class="tooltip-dot" style="background:${isActive ? color : "#444"};box-shadow:${isActive ? "0 0 6px " + color : "none"}"></div>
              <span class="tooltip-status-text" style="color:${isActive ? color : "var(--on-surface-muted)"}">${safeStatus}</span>
              <span style="margin-left:auto;font-family:var(--font-mono);font-size:0.5rem;color:var(--on-surface-muted)">${(a.history || []).length} tasks done</span>
            </div>
          </div>

          <!-- DiceBear Bottts avatar — neon glow matches sidebar color -->
          <div class="ws-agent-avatar"
               style="${
									isActive
										? "background:rgba(0,0,0,0.25);padding:6px;border-radius:6px;box-shadow:0 0 22px " +
											color +
											"55, 0 0 6px " +
											color +
											"99, inset 0 0 12px rgba(0,0,0,0.4)"
										: "padding:6px"
								}">
            ${agentAvatar(a, 64, isActive)}
            <div class="ws-id" style="color:${isActive ? color : "var(--on-surface-muted)"}">${safeId}</div>
          </div>

          <!-- workstation card -->
          <div class="workstation">
            <!-- Monitor -->
            <div class="ws-monitor-wrap">
              <div class="ws-monitor"
                   style="border-color:rgba(${rgb},${isActive ? "0.5" : "0.15"});box-shadow:${isActive ? "0 0 18px rgba(" + rgb + ",0.25),inset 0 0 20px rgba(" + rgb + ",0.05)" : "none"}">
                <div class="ws-monitor-screen" style="color:rgba(${rgb},${isActive ? "0.9" : "0.3"})">
                  ${screenLines.join("<br>")}
                </div>
              </div>
            </div>
            <div class="ws-monitor-stand"></div>
            <div class="ws-monitor-base"></div>

            <!-- Desk surface -->
            <div class="ws-desk-surface"
                 style="border-color:rgba(${rgb},0.2)${isActive ? ";box-shadow:0 4px 0 #060e17,0 0 15px rgba(" + rgb + ",0.06)" : ""}">
              <div class="ws-keyboard"></div>
              <div class="ws-mug"></div>
            </div>
            <div class="ws-desk-ledge"></div>
          </div>
        `;
		container.appendChild(el);
	});
}

function hexToRgb(hex) {
	if (!hex || typeof hex !== "string" || hex.length < 7) return "8,180,220";
	const r = parseInt(hex.slice(1, 3), 16),
		g = parseInt(hex.slice(3, 5), 16),
		b = parseInt(hex.slice(5, 7), 16);
	return [r, g, b].some(isNaN) ? "8,180,220" : `${r},${g},${b}`;
}

// ── AGENT CARDS (icon-status, no bars) ────────────
function renderCards() {
	const list = document.getElementById("agents-list");
	list.innerHTML = "";
	agentData.forEach((a, idx) => {
		if (!a) return;
		const card = document.createElement("div");
		card.className = "agent-card";
		if ((a.status || "").toLowerCase() === "blocked") {
			card.classList.add("blocked");
		}
		if (a.id === _dossierId) {
			card.classList.add("selected");
		}
		card.onclick = () => openDossier(a.id);

		let badgeHtml = "";
		const st = (a.status || "").toLowerCase();
		if (!a.active)
			badgeHtml = `<span class="badge badge-offline">${t("offline").toUpperCase()}</span>`;
		else if (st === "working")
			badgeHtml = `<span class="badge badge-working">${t("working").toUpperCase()}</span>`;
		else if (st === "blocked")
			badgeHtml = `<span class="badge badge-blocked">${t("blocked").toUpperCase()}</span>`;
		else
			badgeHtml = `<span class="badge badge-idle">${t("standby").toUpperCase()}</span>`;

		const netIcon = `<svg width="10" height="10" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path d="M8.111 16.404a5.5 5.5 0 017.778 0M12 20h.01m-7.08-7.071c3.904-3.905 10.236-3.905 14.14 0M1.394 9.393c5.857-5.857 15.355-5.857 21.213 0" stroke-linecap="round"/></svg>`;
		const taskIcon = `<svg width="10" height="10" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" stroke-linecap="round"/></svg>`;
		const lockIcon = `<svg width="10" height="10" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="0"/><path d="M7 11V7a5 5 0 0110 0v4" stroke-linecap="round"/></svg>`;

		card.innerHTML = `
          <div class="desk-badge">D${idx + 1}</div>
          <div class="card-inner">
             <div class="card-top">
              ${agentAvatar(a, 42, a.active)}
              <div class="card-info">
                <div class="card-name">${escapeHtml(a.id || "???")}</div>
                <div class="card-role">${escapeHtml(a.role || "")}</div>
                <div class="card-badges">${badgeHtml}</div>
              </div>
            </div>
            <div class="card-task">
              <span class="card-arrow">▹</span><span>${escapeHtml(a.task || t("awaiting_directive"))}</span>
            </div>
            ${a.active && a.task_id ? `<div class="card-file"><span class="card-file-prompt">&gt;_</span>${escapeHtml(a.task_id)}</div>` : ""}
            <div class="card-icon-row">
              <div class="icon-stat ${a.active ? "active" : ""}">${netIcon} ${a.active ? t("active").toUpperCase() : t("offline").toUpperCase()}</div>
              <div class="icon-stat ${(a.history || []).length ? "green" : ""}">${taskIcon} ${(a.history || []).length} ${t("done")}</div>
              <div class="icon-stat ${a.active ? "gold" : ""}">${lockIcon} ${a.active ? "LOCK_OK" : "UNSECURED"}</div>
            </div>
            <div class="card-meta-row">
                <span>ROOM: ${escapeHtml(a.room || "").toUpperCase()}</span>
                <span>CMD: ${escapeHtml(a.status || "").toUpperCase()}</span>
            </div>
          </div>
        `;
		list.appendChild(card);
	});
}

// ── EVENT LOG with FILTERS ─────────────────────────
let allLogRows = [];

function normalizeLogLine(raw) {
	const m = (raw || "").trim();
	if (!m) return null;
	const low = m.toLowerCase();
	// Drop noisy heartbeat lines from UI stream.
	if (low === "[cycle_start] -" || low === "[idle] -") return null;
	return m;
}

function classifyLog(m) {
	const low = m.toLowerCase();
	if (
		low.includes("[task_start]") ||
		low.includes("processing ") ||
		low.includes("command started for")
	)
		return { tagClass: "pre", tagText: "[TASK START]" };
	if (
		low.includes("[task_done]") ||
		low.includes(" status=completed") ||
		low.includes(" status=success") ||
		low.includes("completed with status=completed") ||
		low.includes("completed with status=success")
	)
		return { tagClass: "post", tagText: "[TASK DONE]" };
	if (
		low.includes("[task_blocked]") ||
		low.includes(" status=blocked") ||
		low.includes(" blocked:")
	)
		return { tagClass: "post", tagText: "[TASK BLOCKED]" };
	if (
		low.includes("[task_failed]") ||
		low.includes(" status=failed") ||
		low.includes("error")
	)
		return { tagClass: "post", tagText: "[TASK ERROR]" };
	if (low.includes("spawn") || low.includes("subagent"))
		return { tagClass: "sub", tagText: "[SUBAGENT]" };
	return { tagClass: "agent", tagText: "[AGENT LOG]" };
}

function renderLog() {
	const body = document.getElementById("log-body");
	const seen = new Set();
	const rows = [];
	for (const a of agentData) {
		const entries = (a.logs || []).slice(-25);
		for (const raw of entries) {
			const n = normalizeLogLine(raw);
			if (!n) continue;
			const key = `${a.id}::${n}`;
			if (seen.has(key)) continue;
			seen.add(key);
			const cls = classifyLog(n);
			rows.push({
				m: n.slice(0, 160),
				id: a.id,
				color: a.color,
				tagClass: cls.tagClass,
				tagText: cls.tagText,
			});
		}
	}
	const limited = rows.slice(-120);
	allLogRows = limited;
	const renderTs = new Date().toTimeString().slice(0, 8);
	body.innerHTML = limited
		.map((r, i) => {
			return `<div class="log-row" data-tag="${r.tagClass}" data-msg="${escapeHtml(r.m).toLowerCase()}" data-id="${(r.id || "").toLowerCase()}">
          <span class="log-ts">${renderTs}</span>
          <span class="log-tag ${r.tagClass}">${r.tagText}</span>
          <span class="log-agent">@${escapeHtml(r.id || "")}...</span>
          <span class="log-msg">${escapeHtml(r.m)}</span>
        </div>`;
		})
		.join("");
	document.getElementById("log-count").textContent = `${limited.length} events`;
	applyLogFilter();
	body.scrollTop = body.scrollHeight;
}

function setFilter(f, btn) {
	activeFilter = f;
	document
		.querySelectorAll(".filter-pill")
		.forEach((p) => p.classList.remove("active"));
	btn.classList.add("active");
	applyLogFilter();
}

function applyLogFilter() {
	const search = (
		document.getElementById("log-search").value || ""
	).toLowerCase();
	document.querySelectorAll(".log-row").forEach((row) => {
		const tag = row.dataset.tag;
		const msg = (row.dataset.msg || "") + " " + (row.dataset.id || "");
		const matchFilter = activeFilter === "all" || tag === activeFilter;
		const matchSearch = !search || msg.includes(search);
		row.classList.toggle("hidden", !(matchFilter && matchSearch));
	});
}

// ── SYSINFO POLLER ─────────────────────────────────
async function pollSysInfo() {
	try {
		const res = await fetch("/api/sysinfo");
		const info = await res.json();
		// CPU / RAM bars
		document.getElementById("sys-cpu").textContent =
			info.cpu_pct.toFixed(1) + "%";
		document.getElementById("sys-ram").textContent =
			info.ram_pct.toFixed(1) + "%";
		document.getElementById("sys-cpu-bar").style.width =
			Math.min(99, info.cpu_pct) + "%";
		document.getElementById("sys-ram-bar").style.width =
			Math.min(99, info.ram_pct) + "%";

		// OpenCode indicator
		const oc = document.getElementById("oc-indicator");
		oc.style.background = info.opencode_active
			? "var(--emerald)"
			: "var(--on-surface-muted)";
		oc.style.boxShadow = info.opencode_active
			? "0 0 8px var(--emerald)"
			: "none";

		// Process list
		const pl = document.getElementById("proc-list");
		if (!info.processes || info.processes.length === 0) {
			pl.innerHTML = '<div class="no-proc">No active processes found</div>';
		} else {
			pl.innerHTML = info.processes
				.map((p) => {
					const cmdLower = (p.cmd || "").toLowerCase();
					const isOC =
						cmdLower.includes("opencode") || cmdLower.includes("codex");
					const isSupv =
						cmdLower.includes("supervisor") ||
						cmdLower.includes("office.py") ||
						cmdLower.includes("main.py");
					const icon = isOC ? "🤖" : isSupv ? "🔧" : "⚙️";
					const bClass = p.cpu > 5 ? "active" : "idle";
					const bLabel = p.cpu > 5 ? "ACTIVE" : "IDLE";
					return `<div class="proc-item">
              <span class="proc-icon">${icon}</span>
              <div class="proc-info">
                <div class="proc-name">${escapeHtml(p.cmd)}</div>
                <div class="proc-cpu">PID:${escapeHtml(p.pid)} · CPU:${escapeHtml(p.cpu)}% · MEM:${escapeHtml(p.mem)}%</div>
              </div>
              <span class="proc-badge ${bClass}">${bLabel}</span>
            </div>`;
				})
				.join("");
		}

		// Native Services update
		const nsList = document.getElementById("native-services");
		if (info.native_services && info.native_services.length > 0) {
			nsList.innerHTML = info.native_services
				.map((s) => {
					const isActive = s.pid !== "-";
					return `
              <div class="proc-item">
                <div class="proc-badge ${isActive ? "active" : "idle"}">${isActive ? "RUNNING" : "STOPPED"}</div>
                <div class="proc-info">
                  <div class="proc-name">${escapeHtml(s.name)}</div>
                  <div class="proc-cpu">${isActive ? "PID: " + escapeHtml(s.pid) : "Exit Code: " + escapeHtml(s.status)}</div>
                </div>
              </div>
            `;
				})
				.join("");
		} else {
			nsList.innerHTML =
				'<div class="no-proc">No Agent Control services found.</div>';
		}
	} catch (e) {
		console.warn("SysInfo poll failed", e);
	}
}
pollSysInfo();
let _sysInfoInterval = setInterval(pollSysInfo, 15000);

// Dropdown toggler for responsive UI actions
function toggleDropdown(event, id) {
	event.stopPropagation();
	const target = document.getElementById(id);
	if (target) {
		const isOpen = target.classList.contains("open");
		// Close all other dropdowns first
		document
			.querySelectorAll(".actions-dropdown")
			.forEach((d) => d.classList.remove("open"));
		if (!isOpen) {
			target.classList.add("open");
		}
	}
}
// Close dropdowns on clicking outside
document.addEventListener("click", (e) => {
	if (!e.target.closest(".actions-dropdown")) {
		document
			.querySelectorAll(".actions-dropdown")
			.forEach((d) => d.classList.remove("open"));
	}
});

// Helper to escape HTML characters
function escapeHtml(str) {
	return String(str ?? "")
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#39;");
}

function openTerminal(dir) {
	const url = "/api/terminal/open?dir=" + encodeURIComponent(dir);
	fetch(url)
		.then((r) => r.json())
		.then((d) => {
			if (d.error) console.warn("openTerminal:", d.error);
		})
		.catch((e) => console.warn("openTerminal fetch error:", e));
}
function terminalButtonHtml(a) {
	const dir = a.runtime && a.runtime.working_dir;
	if (!dir || dir === "." || dir === "[Clone from Git...]" || dir === "")
		return "";
	return `<button class="btn btn-secondary dossier-primary" onclick="openTerminal('${escapeHtml(dir)}')"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>OPEN TERMINAL</button>`;
}

// ── DOSSIER MODAL ─────────────────────────────────
function updateDossierData(id) {
	if (!id) return;
	const a = agentData.find((x) => x.id === id);
	if (!a) return;
	document.getElementById("d-emoji").innerHTML = agentAvatar(a, 80, a.active);
	const taskHeader = a.task_id ? ` · ${a.task_id}` : "";
	document.getElementById("d-name").textContent = `${a.id}${taskHeader}`;

	const taskSubtitle = a.task_id
		? `${a.task_id} · ${a.task || ""}`
		: a.task || "Awaiting next directive";
	document.getElementById("d-uid").textContent =
		"IDENT_UID: " +
		id.replace(/-/g, "") +
		"-SYS-V6 · " +
		taskSubtitle.slice(0, 120);

	const st = (a.status || "").toLowerCase();
	let statusCls = "badge badge-idle";
	if (!a.active) statusCls = "badge badge-offline";
	else if (st === "working") statusCls = "badge badge-working";
	else if (st === "blocked") statusCls = "badge badge-blocked";
	document.getElementById("d-status-badge").innerHTML =
		`<span class="${statusCls}">${escapeHtml((a.status || "").toUpperCase())}</span>`;

	// Update Warning Banner
	const warnEl = document.getElementById("d-warning-banner");
	if (warnEl) {
		if ((a.status || "").toLowerCase() === "blocked") {
			warnEl.style.display = "block";
			warnEl.innerHTML = `⚠️ <strong>${t("limit_blocked_warning")}</strong> ${escapeHtml(a.task || "Agent usage limits/rate limits reached.")}`;
		} else {
			warnEl.style.display = "none";
		}
	}

	document.getElementById("d-stats").innerHTML = `
        <div class="stat-box"><div class="stat-box-bg">✓</div><div class="stat-label">Tasks Completed</div><div class="stat-value">${(a.history || []).length}</div></div>
        <div class="stat-box"><div class="stat-box-bg">◎</div><div class="stat-label">Current Status</div><div class="stat-value cyan">${escapeHtml(a.status || "").toUpperCase()}</div></div>
        <div class="stat-box"><div class="stat-box-bg">⚡</div><div class="stat-label">Node State</div><div class="stat-value ${a.active ? "cyan" : "gold"}">${a.active ? "ACTIVE" : "HALTED"}</div></div>
      `;

	const items = [...(a.history || []), ...(a.task_id ? [a.task_id] : [])];
	document.getElementById("d-timeline").innerHTML = items.length
		? items
				.map((h) => {
					const isActive = h === a.task_id;
					return `<div class="tl-item" onclick="openTask('${encodeURIComponent(String(h))}')">
              <div class="tl-dot ${isActive ? "gold" : ""}"></div>
              <div class="tl-card">
                <div class="tl-id">${escapeHtml(h)}</div>
                <div class="tl-status"><span class="tl-dot-inline" style="background:${isActive ? "var(--secondary)" : "var(--primary)"}"></span>${isActive ? "IN PROGRESS" : "COMPLETED"}</div>
              </div>
            </div>`;
				})
				.join("")
		: `<div style="font-size:0.7rem;color:var(--on-surface-muted);font-family:var(--font-mono)">${t("no_history_logged")}</div>`;

	const term = document.getElementById("d-terminal");
	const isAtBottom =
		term.scrollHeight - term.clientHeight <= term.scrollTop + 15;

	const dossierTs = new Date().toTimeString().slice(0, 8);
	term.innerHTML =
		(a.logs || [])
			.map((l) => {
				if (!l) return "";
				let col = "var(--on-surface-muted)";
				let label = "LOG";
				const msg = String(l);
				if (
					msg.toLowerCase().includes("error") ||
					msg.toLowerCase().includes("fail")
				) {
					col = "var(--error)";
					label = "WARN";
				} else if (
					msg.toLowerCase().includes("processing") ||
					msg.toLowerCase().includes("task")
				) {
					col = "var(--secondary)";
					label = "TASK";
				} else if (
					msg.toLowerCase().includes("complet") ||
					msg.toLowerCase().includes("success")
				) {
					col = "var(--emerald)";
					label = "OK";
				}
				return `<div style="display:flex;gap:10px;margin-bottom:3px;white-space:pre-wrap;word-break:break-all;"><span style="color:rgba(129,236,255,0.25);flex-shrink:0">[${dossierTs}]</span><span style="color:${col};font-weight:700;min-width:35px;flex-shrink:0">${label}:</span><span style="color:var(--on-surface-muted)">${escapeHtml(msg)}</span></div>`;
			})
			.join("") +
		'<div style="padding-top:6px"><span style="color:var(--primary)" class="blink">_</span></div>';

	if (isAtBottom) {
		term.scrollTop = term.scrollHeight;
	}

	document.getElementById("d-footer").innerHTML = `
        <button class="btn btn-ghost" onclick="closeDossier()"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 6l12 12M18 6L6 18"/></svg>CLOSE DOSSIER</button>
        <!-- Primary inline buttons (desktop only) -->
        <button class="btn btn-primary dossier-primary" onclick="editAgentFromDossier('${encodeURIComponent(a.id)}')"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7M18.5 2.5a2.121 2.121 0 113 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>EDIT AGENT</button>
        <button class="btn btn-secondary dossier-primary" onclick="agentAction('${encodeURIComponent(a.id)}','restart')"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 4v5h5M20 20v-5h-5M20 9A9 9 0 004.93 4.93M4 15a9 9 0 0015.07 4.07"/></svg>REBOOT AGENT</button>
        <button class="btn btn-secondary dossier-primary" onclick="agentAction('${encodeURIComponent(a.id)}','install')"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3v12m0 0l4-4m-4 4l-4-4M4 21h16"/></svg>INSTALL</button>
        <button class="btn btn-secondary dossier-primary" onclick="clearAgentRuntime('${encodeURIComponent(a.id)}')"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M8 6V4h8v2m-1 0v14H9V6"/><path d="M10 10v6M14 10v6"/></svg>CLEAR RUNTIME</button>
        ${terminalButtonHtml(a)}
        <!-- Secondary + mobile actions dropdown -->
        <div class="actions-dropdown" id="dossier-actions-dropdown">
          <button class="btn btn-secondary dropdown-trigger" onclick="toggleDropdown(event, 'dossier-actions-dropdown')">
            MORE ▾
          </button>
          <div class="dropdown-content">
            <!-- Primary actions repeated for mobile (hidden on desktop) -->
            <button class="btn btn-primary dossier-mobile-action" onclick="editAgentFromDossier('${encodeURIComponent(a.id)}')"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7M18.5 2.5a2.121 2.121 0 113 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>EDIT AGENT</button>
            <button class="btn btn-secondary dossier-mobile-action" onclick="agentAction('${encodeURIComponent(a.id)}','restart')"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 4v5h5M20 20v-5h-5M20 9A9 9 0 004.93 4.93M4 15a9 9 0 0015.07 4.07"/></svg>REBOOT AGENT</button>
            <button class="btn btn-secondary dossier-mobile-action" onclick="agentAction('${encodeURIComponent(a.id)}','install')"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3v12m0 0l4-4m-4 4l-4-4M4 21h16"/></svg>INSTALL</button>
            <button class="btn btn-secondary dossier-mobile-action" onclick="clearAgentRuntime('${encodeURIComponent(a.id)}')"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M8 6V4h8v2m-1 0v14H9V6"/><path d="M10 10v6M14 10v6"/></svg>CLEAR RUNTIME</button>
            <div class="dropdown-divider dossier-mobile-action"></div>
            <!-- Secondary actions -->
            <button class="btn btn-secondary" onclick="agentAction('${encodeURIComponent(a.id)}','run_once')"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 3l14 9-14 9V3z"/></svg>RUN ONCE</button>
            <button class="btn btn-secondary" onclick="agentAction('${encodeURIComponent(a.id)}','clear_cooldown','${encodeURIComponent(a.task_id || "")}')"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 4v5h5M20 20v-5h-5M20 9A9 9 0 004.93 4.93M4 15a9 9 0 0015.07 4.07"/></svg>CLEAR COOLDOWN</button>
            <button class="btn btn-secondary" onclick="agentAction('${encodeURIComponent(a.id)}','stop')"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="6" y="6" width="12" height="12"/></svg>HALT NODE</button>
            <button class="btn btn-secondary" onclick="agentAction('${encodeURIComponent(a.id)}','uninstall')"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M8 6V4h8v2m-1 0v14H9V6"/></svg>UNINSTALL</button>
            <button class="btn btn-gold" onclick="openProviderTest('${encodeURIComponent(a.id)}','${encodeURIComponent(a.role || a.id)}')"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12l5 5L20 7"/></svg>TEST PROVIDER</button>
            <button class="btn btn-secondary" onclick="openTaskPreview('${encodeURIComponent(a.id)}')"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/><path d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/></svg>PREVIEW TASKS</button>
            <div class="dropdown-divider"></div>
            <button class="btn btn-danger" onclick="deleteAgentFromDossier('${encodeURIComponent(a.id)}')"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M8 6V4h8v2m-1 0v14H9V6"/></svg>DELETE AGENT</button>
          </div>
        </div>
        `;
}

async function openDossier(id) {
	_dossierId = id;
	updateDossierData(id);
	document.getElementById("dossier-backdrop").classList.add("open");
	renderCards();
	renderDesks();
	await loadRunHistory(id);
}
function closeDossier() {
	document.getElementById("dossier-backdrop").classList.remove("open");
	_dossierId = null;
	renderCards();
	renderDesks();
}

// ── PROVIDER TEST ─────────────────────────────────
async function loadRunHistory(agentId) {
	const el = document.getElementById("d-run-history");
	if (!el || !agentId) return;
	el.innerHTML =
		'<div style="color:var(--on-surface-muted);padding:8px">Loading...</div>';
	try {
		const res = await fetch(`/api/agents/${agentId}/runs?limit=30`);
		if (!res.ok) throw new Error("HTTP " + res.status);
		const data = await res.json();
		if (data.error) throw new Error(data.error);
		if (!data.items || data.items.length === 0) {
			el.innerHTML =
				data.db_found === false
					? '<div style="color:var(--on-surface-muted);padding:8px">No state.db found for this agent yet. Run the agent at least once.</div>'
					: '<div style="color:var(--on-surface-muted);padding:8px">No run history yet.</div>';
			return;
		}
		const STATUS_COLOR = {
			success: "var(--emerald,#2ecc71)",
			completed: "var(--emerald,#2ecc71)",
			failed: "var(--danger,#e74c3c)",
			blocked: "var(--gold,#f4a261)",
			error: "var(--danger,#e74c3c)",
		};
		el.innerHTML = data.items
			.map((r) => {
				const sc = STATUS_COLOR[r.status] || "var(--on-surface-muted)";
				const dur = r.duration_s != null ? r.duration_s + "s" : "—";
				const ts = r.started_at
					? r.started_at.replace("T", " ").slice(0, 19)
					: "";
				const summary = (r.summary || "").slice(0, 100);
				return `<div style="display:grid;grid-template-columns:80px 1fr auto;gap:6px;align-items:center;padding:5px 6px;border-bottom:1px solid rgba(255,255,255,0.04)">
            <span style="color:${sc};font-weight:700;font-size:0.55rem">${escapeHtml(r.status || "").toUpperCase()}</span>
            <div>
              <div style="color:var(--primary);font-size:0.6rem;font-weight:600">${escapeHtml(r.task_identifier || "—")}</div>
              <div style="color:var(--on-surface-muted);font-size:0.55rem">${escapeHtml(summary)}</div>
              <div style="color:rgba(255,255,255,0.2);font-size:0.5rem">${escapeHtml(ts)}</div>
            </div>
            <span style="color:var(--on-surface-muted);font-size:0.55rem;white-space:nowrap">${escapeHtml(dur)}</span>
          </div>`;
			})
			.join("");
	} catch (e) {
		console.warn("loadRunHistory error:", e);
		el.innerHTML = `<div style="color:var(--danger,#e74c3c);padding:8px">Error: ${escapeHtml(e.message)}</div>`;
	}
}
function openProviderTest(agentId, label) {
	_testAgentId = agentId;
	document.getElementById("pt-agent-label").textContent =
		`AGENT — ${label || agentId}`;
	document.getElementById("pt-status").innerHTML =
		'<span class="blink">▶</span>&nbsp;Awaiting test run...';
	document.getElementById("pt-exit-code").textContent = "—";
	document.getElementById("pt-elapsed").textContent = "—";
	document.getElementById("pt-result").textContent = "—";
	document.getElementById("pt-result").style.color = "var(--on-surface-muted)";
	document.getElementById("pt-command").textContent = "—";
	document.getElementById("pt-stdout").textContent = "—";
	document.getElementById("pt-stderr").textContent = "—";
	document.getElementById("provider-test-backdrop").classList.add("open");
	runProviderTest();
}
function closeProviderTest() {
	document.getElementById("provider-test-backdrop").classList.remove("open");
	_testAgentId = null;
}
async function runProviderTest() {
	const currentId = _testAgentId;
	if (!currentId) return;
	const btn = document.getElementById("pt-rerun-btn");
	btn.disabled = true;
	btn.textContent = "RUNNING...";
	document.getElementById("pt-status").innerHTML =
		'<span class="blink">▶</span>&nbsp;Running provider test...';
	document.getElementById("pt-exit-code").textContent = "…";
	document.getElementById("pt-elapsed").textContent = "…";
	document.getElementById("pt-result").textContent = "…";
	const start = Date.now();
	try {
		const res = await fetch(`/api/agents/${currentId}/test-provider`, {
			method: "POST",
		});
		if (_testAgentId !== currentId) return;
		if (!res.ok) {
			const text = await res.text();
			throw new Error("HTTP " + res.status + " — " + text.slice(0, 200));
		}
		const data = await res.json();
		if (_testAgentId !== currentId) return;
		const elapsed = ((Date.now() - start) / 1000).toFixed(1);
		if (data.error) {
			document.getElementById("pt-status").innerHTML =
				`<span style="color:var(--danger,#e74c3c)">✖</span>&nbsp;Error: ${escapeHtml(data.error)}`;
			document.getElementById("pt-result").textContent = "ERROR";
			document.getElementById("pt-result").style.color =
				"var(--danger,#e74c3c)";
			document.getElementById("pt-exit-code").textContent = String(
				data.exit_code ?? "—",
			);
			document.getElementById("pt-elapsed").textContent =
				(data.elapsed_s ?? elapsed) + "s";
			document.getElementById("pt-command").textContent = data.command || "—";
			document.getElementById("pt-stdout").textContent =
				data.stdout || "(empty)";
			document.getElementById("pt-stderr").textContent =
				data.stderr || data.error;
		} else {
			const ok = data.ok;
			document.getElementById("pt-status").innerHTML = ok
				? '<span style="color:var(--success,#27ae60)">✔</span>&nbsp;Provider responded successfully'
				: '<span style="color:var(--danger,#e74c3c)">✖</span>&nbsp;Provider exited with non-zero code';
			document.getElementById("pt-exit-code").textContent = String(
				data.exit_code ?? "—",
			);
			document.getElementById("pt-exit-code").style.color = ok
				? "var(--success,#27ae60)"
				: "var(--danger,#e74c3c)";
			document.getElementById("pt-elapsed").textContent =
				(data.elapsed_s ?? elapsed) + "s";
			document.getElementById("pt-result").textContent = ok ? "PASS" : "FAIL";
			document.getElementById("pt-result").style.color = ok
				? "var(--success,#27ae60)"
				: "var(--danger,#e74c3c)";
			document.getElementById("pt-command").textContent = data.command || "—";
			document.getElementById("pt-stdout").textContent =
				data.stdout || "(empty)";
			document.getElementById("pt-stderr").textContent =
				data.stderr || "(empty)";
		}
	} catch (e) {
		console.warn("runProviderTest error:", e);
		document.getElementById("pt-status").innerHTML =
			`<span style="color:var(--danger,#e74c3c)">✖</span>&nbsp;Request failed: ${escapeHtml(e.message)}`;
	} finally {
		btn.disabled = false;
		btn.textContent = "RUN AGAIN";
	}
}

// ── TASK SOURCE PREVIEW ───────────────────────────
let _previewAgentId = null;
function openTaskPreview(agentId) {
	_previewAgentId = agentId;
	document.getElementById("tp-agent-label").textContent = `AGENT — ${agentId}`;
	document.getElementById("tp-status").innerHTML =
		'<span class="blink">▶</span>&nbsp;Fetching task sources...';
	document.getElementById("tp-details").textContent = "—";
	document.getElementById("tp-list").innerHTML = "";
	document.getElementById("tp-count").textContent = "0 tasks found";
	document.getElementById("task-preview-backdrop").classList.add("open");
	runTaskPreview();
}
function closeTaskPreview() {
	document.getElementById("task-preview-backdrop").classList.remove("open");
	_previewAgentId = null;
}
async function runTaskPreview() {
	if (!_previewAgentId) return;
	const btn = document.getElementById("tp-refresh-btn");
	btn.disabled = true;
	btn.textContent = "REFRESHING...";
	document.getElementById("tp-status").innerHTML =
		'<span class="blink">▶</span>&nbsp;Fetching active task queue...';
	document.getElementById("tp-list").innerHTML =
		'<div style="color:var(--on-surface-muted);font-family:var(--font-mono);font-size:0.7rem;padding:8px">Querying task tracker adapter...</div>';
	try {
		const res = await fetch(`/api/agents/${_previewAgentId}/task-preview`);
		const data = await res.json();
		if (data.error) {
			throw new Error(data.error);
		}

		// Populate Details box
		let detailsHtml = `<strong>Source Type:</strong> ${escapeHtml(data.source || "").toUpperCase()}`;
		if (data.source === "local") {
			detailsHtml += ` | <strong>Path:</strong> ${escapeHtml(data.path)}`;
		} else if (data.source === "github") {
			detailsHtml += ` | <strong>Repository:</strong> ${escapeHtml(data.repo)}`;
		}
		document.getElementById("tp-details").innerHTML = detailsHtml;

		let listHtml = "";
		const listEl = document.getElementById("tp-list");

		if (data.source === "local") {
			const buckets = data.buckets || {};
			let allLocalTasks = [];
			for (const [bucket, items] of Object.entries(buckets)) {
				items.forEach((t) => {
					allLocalTasks.push({ ...t, bucket });
				});
			}

			if (allLocalTasks.length === 0) {
				listHtml =
					'<div style="color:var(--on-surface-muted);font-family:var(--font-mono);font-size:0.65rem;padding:12px;text-align:center">No task files (*.md) found in local directories.</div>';
			} else {
				const BUCKET_COLORS = {
					todo: "var(--primary)",
					"in-progress": "var(--secondary)",
					done: "var(--emerald)",
					blocked: "var(--gold,#f4a261)",
				};

				listHtml = allLocalTasks
					.map((t) => {
						const color = BUCKET_COLORS[t.bucket] || "var(--on-surface-muted)";
						const sizeKB = (t.size_bytes / 1024).toFixed(1);
						return `
                <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 12px;background:rgba(255,255,255,0.02);border:1px solid rgba(255,255,255,0.04);border-radius:4px">
                  <div style="flex:1">
                    <div style="font-family:var(--font-mono);font-size:0.65rem;color:var(--on-surface);font-weight:600">${escapeHtml(t.title)}</div>
                    <div style="font-family:var(--font-mono);font-size:0.55rem;color:var(--on-surface-muted);margin-top:2px">File: ${escapeHtml(t.id)}.md (${escapeHtml(sizeKB)} KB)</div>
                  </div>
                  <span style="font-family:var(--font-mono);font-size:0.55rem;font-weight:bold;color:${color};text-transform:uppercase;padding:2px 6px;background:rgba(255,255,255,0.02);border:1px solid ${color}33;border-radius:3px">${escapeHtml(t.bucket)}</span>
                </div>
              `;
					})
					.join("");
			}
			document.getElementById("tp-count").textContent =
				`${allLocalTasks.length} local tasks found`;
		} else if (data.source === "github") {
			const items = data.items || [];
			if (items.length === 0) {
				listHtml =
					'<div style="color:var(--on-surface-muted);font-family:var(--font-mono);font-size:0.65rem;padding:12px;text-align:center">No open issues found matching task criteria.</div>';
			} else {
				listHtml = items
					.map((t) => {
						const labelsHtml = (t.labels || [])
							.map(
								(l) =>
									`<span style="font-size:0.5rem;padding:1px 4px;background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.1);border-radius:2px;color:var(--on-surface-muted)">${l}</span>`,
							)
							.join(" ");

						const stateColor =
							t.state === "open" ? "var(--emerald)" : "var(--on-surface-muted)";

						return `
                <div style="padding:10px 12px;background:rgba(255,255,255,0.02);border:1px solid rgba(255,255,255,0.04);border-radius:4px;display:flex;flex-direction:column;gap:4px">
                  <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px">
                    <a href="${t.url}" target="_blank" style="font-family:var(--font-mono);font-size:0.65rem;color:var(--primary);font-weight:600;text-decoration:none;display:flex;align-items:center;gap:4px">
                      ${t.identifier} <svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6M15 3h6v6M10 14L21 3"/></svg>
                    </a>
                    <span style="font-family:var(--font-mono);font-size:0.55rem;color:${stateColor};font-weight:bold">${(t.state || "").toUpperCase()}</span>
                  </div>
                  <div style="font-size:0.65rem;color:var(--on-surface);font-weight:500">${t.title}</div>
                  ${t.description_preview ? `<div style="font-size:0.55rem;color:var(--on-surface-muted);line-height:1.4;background:rgba(0,0,0,0.15);padding:6px;border-radius:2px;margin:2px 0">${t.description_preview}</div>` : ""}
                  ${labelsHtml ? `<div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:2px">${labelsHtml}</div>` : ""}
                </div>
              `;
					})
					.join("");
			}
			document.getElementById("tp-count").textContent =
				`${items.length} issues fetched`;
		}

		listEl.innerHTML = listHtml;
		document.getElementById("tp-status").innerHTML =
			'<span style="color:var(--emerald)">●</span>&nbsp;Active tasks retrieved successfully.';
	} catch (e) {
		console.warn("openTaskPreview error:", e);
		document.getElementById("tp-list").innerHTML = `
          <div style="color:var(--danger,#e74c3c);font-family:var(--font-mono);font-size:0.65rem;padding:12px;background:rgba(231,76,60,0.05);border:1px solid rgba(231,76,60,0.15);border-radius:4px">
            <strong>Fetch Error:</strong> ${escapeHtml(e.message)}
          </div>
        `;
		document.getElementById("tp-status").innerHTML =
			'<span style="color:var(--danger,#e74c3c)">●</span>&nbsp;Task fetch aborted.';
	} finally {
		btn.disabled = false;
		btn.textContent = "↻ REFRESH";
	}
}

async function clearAgentRuntime(agentId) {
	const ok = confirm(
		`Clear runtime files under data/agents/${agentId}? This removes state DB, logs, locks, and task cache for that agent.`,
	);
	if (!ok) return;
	await agentAction(agentId, "clear_agent_runtime");
}
async function editAgentFromDossier(id) {
	_lastEditedAgentId = id;
	closeDossier();
	document.getElementById("ctrl-backdrop").classList.add("open");
	await loadCtrlAgents();
	await loadRuntimeConfig();
	await selectAgent(id);
}

// ── TASK MODAL ────────────────────────────────────
async function openTask(id) {
	document.getElementById("task-backdrop").classList.add("open");
	document.getElementById("t-id").textContent = id;
	document.getElementById("t-body").innerHTML =
		`<div style="color:var(--on-surface-muted);font-family:var(--font-mono)">ISSUE: ${escapeHtml(id)}<br><br>Task detail viewer not available — Linear integration has been removed.<br><span class="blink">_</span></div>`;
	document.getElementById("t-linear-link").href = "#";
}
function closeTask() {
	document.getElementById("task-backdrop").classList.remove("open");
}

async function agentAction(id, action, taskId = "", btn = null) {
	console.log(`Triggering ${action} for ${id}...`);
	btn = btn || event?.target || null;
	const originalText = btn ? btn.textContent : "";
	if (btn) {
		btn.textContent = "...";
		btn.disabled = true;
	}
	try {
		const payload = taskId ? { action, task_id: taskId } : { action };
		const res = await fetch(`/api/agent/${id}/action`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(payload),
		});
		const data = await res.json();
		if (btn) {
			if (data.ok) {
				btn.textContent = "DONE";
				setTimeout(() => {
					btn.textContent = originalText;
					btn.disabled = false;
				}, 1000);
			} else {
				btn.textContent = "ERR";
				setTimeout(() => {
					btn.textContent = originalText;
					btn.disabled = false;
				}, 2000);
			}
		}
		if (!data.ok) console.error(data.error);
	} catch (e) {
		console.warn("agentAction error:", action, id, e);
		if (btn) {
			btn.textContent = "FAIL";
			setTimeout(() => {
				btn.textContent = originalText;
				btn.disabled = false;
			}, 2000);
		}
	}
}

// ── AGENT CONTROL UI ─────────────────────────────
let ctrlAgents = [];
let availableCliTools = [];
let selectedAgentId = null;
const DEFAULT_WORKING_DIR_OPTIONS = [".", "agent-ctrl", "engine", "reference"];
const DEFAULT_RUNTIME_SETTINGS = {
	TARGET_REPO_DIR: ".",
	AGENT_SKIP_PERMISSIONS: "true",
};
const DEFAULT_RUNTIME_SECRETS = {
	TELEGRAM_BOT_TOKEN: "",
	TELEGRAM_CHAT_ID: "",
	OPENROUTER_API_KEY: "",
};

function ensureOption(select, value, label = value) {
	const existing = Array.from(select.options).some((o) => o.value === value);
	if (!existing) {
		const opt = document.createElement("option");
		opt.value = value;
		opt.textContent = label;
		select.appendChild(opt);
	}
}

async function initWorkingDirOptions(selected = "") {
	const select = document.getElementById("c-working-dir");
	select.innerHTML = "";

	let gitProjects = [];
	try {
		const res = await fetch("/api/git/projects");
		const data = await res.json();
		if (data.ok && data.projects) {
			gitProjects = data.projects.map((p) => p.path);
		}
	} catch (e) {
		console.error("Failed to load git projects for dropdown", e);
	}

	const options = Array.from(
		new Set(
			[...DEFAULT_WORKING_DIR_OPTIONS, ...gitProjects, selected].filter(
				Boolean,
			),
		),
	);
	if (!options.includes("[Clone from Git...]")) {
		options.push("[Clone from Git...]");
	}
	options.forEach((opt) => {
		const el = document.createElement("option");
		el.value = opt;
		el.textContent = opt;
		select.appendChild(el);
	});
	select.value = selected || ".";
}

async function refreshAgentDocs() {
	const select = document.getElementById("c-working-dir");
	if (!select) return;
	const workingDir = select.value.trim();
	if (!workingDir || workingDir === "[Clone from Git...]") return;

	const id = selectedAgentId || "new-agent";
	try {
		const url =
			"/api/agents/" +
			id +
			"/docs?working_dir=" +
			encodeURIComponent(workingDir);
		const d = await fetch(url).then((r) => r.json());
		if (d && d.exists) {
			document.getElementById("c-docs").value = d.docs || "";
			document.getElementById("ctrl-docs-path").textContent = d.path || "-";
		} else {
			document.getElementById("c-docs").value = "";
			document.getElementById("ctrl-docs-path").textContent = d.path || "-";
		}
	} catch (e) {
		console.warn("refreshAgentDocs fetch error:", e);
	}
}

function checkGitPanelVisibility() {
	const workingDir = document.getElementById("c-working-dir").value;
	const repoUrl = document.getElementById("c-git-repo").value.trim();
	const container = document.querySelector(".git-integration-container");
	if (!container) return;
	if (workingDir === "[Clone from Git...]" || repoUrl) {
		container.style.display = "block";
	} else {
		container.style.display = "none";
	}
}

document.getElementById("c-working-dir").addEventListener("change", () => {
	checkGitPanelVisibility();
	refreshAgentDocs();
});
document
	.getElementById("c-git-repo")
	.addEventListener("input", checkGitPanelVisibility);

function addKvRow(containerId, key = "", value = "", lockedKey = false) {
	const root = document.getElementById(containerId);
	const row = document.createElement("div");
	row.className = "kv-row";
	row.dataset.locked = lockedKey ? "1" : "0";
	row.innerHTML = `
        <input class="ctrl-input kv-key ${lockedKey ? "kv-key-locked" : ""}" placeholder="KEY"/>
         <input class="ctrl-input kv-value" placeholder="VALUE" value="${escapeHtml(String(value))}"/>
        <button class="btn btn-secondary kv-del" type="button">${lockedKey ? "LOCK" : "DEL"}</button>
      `;
	const keyInput = row.querySelector(".kv-key");
	keyInput.value = key || "";
	keyInput.readOnly = !!lockedKey;
	const delBtn = row.querySelector(".kv-del");
	delBtn.disabled = !!lockedKey;
	delBtn.onclick = () => row.remove();
	root.appendChild(row);
}

function setKvRows(containerId, values = {}, defaults = {}) {
	const root = document.getElementById(containerId);
	root.innerHTML = "";
	const defaultsObj = defaults || {};
	const valuesObj = values || {};
	// 1) Always render default keys as locked (name immutable)
	Object.keys(defaultsObj)
		.sort((a, b) => a.localeCompare(b))
		.forEach((k) =>
			addKvRow(containerId, k, valuesObj[k] ?? defaultsObj[k] ?? "", true),
		);
	// 2) Render custom keys as editable rows
	Object.keys(valuesObj)
		.filter((k) => !(k in defaultsObj))
		.sort((a, b) => a.localeCompare(b))
		.forEach((k) => addKvRow(containerId, k, valuesObj[k] ?? "", false));
}

function kvRowsToObj(containerId) {
	const out = {};
	const rows = document.querySelectorAll(`#${containerId} .kv-row`);
	for (const row of rows) {
		const key = (row.querySelector(".kv-key")?.value || "").trim();
		const value = row.querySelector(".kv-value").value;
		if (!key) continue;
		out[key] = value;
	}
	return out;
}

let activeInfoTipAnchor = null;
let activeInfoTipRaf = 0;
function hideInfoTooltip() {
	activeInfoTipAnchor = null;
	const tooltip = document.getElementById("global-info-tooltip");
	if (!tooltip) return;
	tooltip.classList.remove("show");
	tooltip.setAttribute("aria-hidden", "true");
}
function positionInfoTooltip(anchor) {
	const tooltip = document.getElementById("global-info-tooltip");
	if (!tooltip || !anchor) return;
	const tip = (anchor.dataset.tip || "").trim();
	if (!tip) {
		hideInfoTooltip();
		return;
	}
	tooltip.textContent = tip;
	tooltip.style.display = "block";
	tooltip.classList.add("show");
	tooltip.setAttribute("aria-hidden", "false");
	tooltip.dataset.placement = "top";
	const anchorRect = anchor.getBoundingClientRect();
	const pad = 12;
	const gap = 10;
	const tipRect = tooltip.getBoundingClientRect();
	let left = anchorRect.left + anchorRect.width / 2 - tipRect.width / 2;
	left = Math.max(pad, Math.min(left, window.innerWidth - tipRect.width - pad));
	let top = anchorRect.top - tipRect.height - gap;
	let placement = "top";
	if (top < pad) {
		top = anchorRect.bottom + gap;
		placement = "bottom";
	}
	top = Math.max(pad, Math.min(top, window.innerHeight - tipRect.height - pad));
	tooltip.style.left = `${left}px`;
	tooltip.style.top = `${top}px`;
	tooltip.dataset.placement = placement;
}
function showInfoTooltip(anchor) {
	activeInfoTipAnchor = anchor;
	const tooltip = document.getElementById("global-info-tooltip");
	if (!tooltip) return;
	tooltip.style.display = "block";
	if (activeInfoTipRaf) cancelAnimationFrame(activeInfoTipRaf);
	activeInfoTipRaf = requestAnimationFrame(() => {
		if (activeInfoTipAnchor !== anchor) return;
		positionInfoTooltip(anchor);
	});
}
function bindInfoTooltips() {
	document.querySelectorAll(".info-tip-wrap").forEach((el) => {
		if (el.dataset.boundInfoTip === "1") return;
		el.dataset.boundInfoTip = "1";
		el.addEventListener("mouseenter", () => showInfoTooltip(el));
		el.addEventListener("focus", () => showInfoTooltip(el));
		el.addEventListener("mouseleave", hideInfoTooltip);
		el.addEventListener("blur", hideInfoTooltip);
		el.addEventListener("click", () => showInfoTooltip(el));
	});
	if (!window.__infoTipScrollBound) {
		window.__infoTipScrollBound = true;
		window.addEventListener(
			"scroll",
			() => {
				if (activeInfoTipAnchor) positionInfoTooltip(activeInfoTipAnchor);
			},
			{ passive: true },
		);
		window.addEventListener("resize", () => {
			if (activeInfoTipAnchor) positionInfoTooltip(activeInfoTipAnchor);
		});
		document.addEventListener("keydown", (event) => {
			if (event.key === "Escape") hideInfoTooltip();
		});
		document.addEventListener("click", (event) => {
			if (!event.target.closest(".info-tip-wrap")) hideInfoTooltip();
		});
	}
}

async function openCtrl() {
	document.getElementById("ctrl-backdrop").classList.add("open");
	await Promise.all([
		loadCtrlAgents().catch((e) =>
			console.error("Error loading control plane agents:", e),
		),
		loadRuntimeConfig().catch((e) =>
			console.error("Error loading control plane runtime config:", e),
		),
		loadAvailableSkills().catch((e) =>
			console.error("Error loading control plane skills:", e),
		),
	]);
}
async function closeCtrl() {
	await refreshAgentStates();
	if (_lastEditedAgentId) {
		await openDossier(_lastEditedAgentId);
		_lastEditedAgentId = null;
	} else {
		renderCards();
		renderDesks();
	}
	document.getElementById("ctrl-backdrop").classList.remove("open");
}
async function openConfigModal() {
	document.getElementById("cfg-backdrop").classList.add("open");
	await loadRuntimeConfig();
	await loadRuntimeInspector(true);
}
function closeConfigModal() {
	document.getElementById("cfg-backdrop").classList.remove("open");
}
let currentEditorTarget = "prompt";
let _promptPreviewOpen = false;
let _promptPreviewDebounceTimer = null;
async function openPromptEditor(target = "prompt") {
	currentEditorTarget = target;
	const targetId = target === "docs" ? "c-docs" : "c-prompt";
	const src = document.getElementById(targetId).value || "";
	document.getElementById("prompt-editor-text").value = src;
	const improveInput = document.getElementById("prompt-improve-instruction");
	if (improveInput) {
		improveInput.value =
			localStorage.getItem("ac_prompt_improve_instruction") ||
			DEFAULT_IMPROVE_INSTRUCTION;
	}
	// Reset variable preview panel
	const previewPanel = document.getElementById("prompt-var-preview");
	if (previewPanel) {
		previewPanel.style.display = "none";
		_promptPreviewOpen = false;
	}
	initPromptSuggestions();
	await loadPromptLibrary();
	await loadPromptSuggestions();
	document.getElementById("prompt-backdrop").classList.add("open");
}
function closePromptEditor() {
	document.getElementById("prompt-backdrop").classList.remove("open");
	_promptPreviewOpen = false;
}
async function openGitProjectsModal() {
	document.getElementById("git-projects-backdrop").classList.add("open");
	await Promise.all([loadGitProjects(), loadGitHubReposBrowser()]);
}
function closeGitProjectsModal() {
	document.getElementById("git-projects-backdrop").classList.remove("open");
}
function togglePromptPreview() {
	_promptPreviewOpen = !_promptPreviewOpen;
	const panel = document.getElementById("prompt-var-preview");
	if (panel) panel.style.display = _promptPreviewOpen ? "block" : "none";
	if (_promptPreviewOpen) loadPromptVarPreview();
}
function debouncedPromptPreview() {
	if (!_promptPreviewOpen) return;
	clearTimeout(_promptPreviewDebounceTimer);
	_promptPreviewDebounceTimer = setTimeout(loadPromptVarPreview, 600);
}
async function loadPromptVarPreview() {
	const agentId = selectedAgentId;
	const tableEl = document.getElementById("prompt-var-table");
	const renderedEl = document.getElementById("prompt-rendered-text");
	if (!tableEl || !renderedEl) return;
	// Detect {{VAR}} in current editor text for instant client-side preview
	const text = document.getElementById("prompt-editor-text").value || "";
	const vars = [
		...new Set((text.match(/\{\{(\w+)\}\}/g) || []).map((v) => v.slice(2, -2))),
	];
	if (!vars.length) {
		tableEl.innerHTML =
			'<div style="color:var(--on-surface-muted);padding:8px">No {{variables}} detected in prompt.</div>';
		renderedEl.textContent = text.slice(0, 500) || "(empty)";
		return;
	}
	if (!agentId) {
		tableEl.innerHTML =
			'<div style="color:var(--gold,#f4a261);padding:8px">Open an agent config to resolve variables.</div>';
		return;
	}
	tableEl.innerHTML =
		'<div style="color:var(--on-surface-muted);padding:8px">Resolving...</div>';
	try {
		const res = await fetch(`/api/agents/${agentId}/preview-prompt`);
		const data = await res.json();
		if (data.error) {
			tableEl.innerHTML = `<div style="color:var(--danger,#e74c3c);padding:8px">Error: ${escapeHtml(data.error)}</div>`;
			return;
		}
		const SOURCE_COLOR = {
			"agent.runtime.env": "var(--primary)",
			secret: "var(--gold,#f4a261)",
			setting: "var(--secondary)",
			"os.environ": "var(--emerald,#2ecc71)",
			unresolved: "var(--danger,#e74c3c)",
		};
		if (!data.variables.length) {
			tableEl.innerHTML =
				'<div style="color:var(--on-surface-muted);padding:8px">No {{variables}} in saved prompt.</div>';
		} else {
			tableEl.innerHTML = [
				'<div style="display:grid;grid-template-columns:130px 1fr 110px;gap:0;background:rgba(255,255,255,0.03)">' +
					'<div style="padding:4px 8px;font-weight:700;color:rgba(255,255,255,0.3);font-size:0.5rem">VARIABLE</div>' +
					'<div style="padding:4px 8px;font-weight:700;color:rgba(255,255,255,0.3);font-size:0.5rem">VALUE</div>' +
					'<div style="padding:4px 8px;font-weight:700;color:rgba(255,255,255,0.3);font-size:0.5rem">SOURCE</div></div>',
				...data.variables.map((v) => {
					const sc = SOURCE_COLOR[v.source] || "var(--on-surface-muted)";
					const val = v.value ? v.value.slice(0, 60) : "(unresolved)";
					return (
						`<div style="display:grid;grid-template-columns:130px 1fr 110px;border-top:1px solid rgba(255,255,255,0.04)">` +
						`<div style="padding:4px 8px;color:var(--primary)">{{${escapeHtml(v.var)}}}</div>` +
						`<div style="padding:4px 8px;color:var(--on-surface-muted);word-break:break-all">${escapeHtml(val)}</div>` +
						`<div style="padding:4px 8px;color:${sc};font-size:0.52rem">${escapeHtml(v.source)}</div></div>`
					);
				}),
			].join("");
		}
		renderedEl.textContent = (data.prompt_rendered || "").slice(0, 800);
	} catch (e) {
		console.warn("loadPromptLibrary error:", e);
		tableEl.innerHTML = `<div style="color:var(--danger,#e74c3c);padding:8px">Request failed: ${escapeHtml(e.message)}</div>`;
	}
}
async function openRuntimeInspector() {
	document.getElementById("ins-backdrop").classList.add("open");
	await loadRuntimeInspector();
}
function closeRuntimeInspector() {
	document.getElementById("ins-backdrop").classList.remove("open");
}
function applyPromptEditor() {
	const txt = document.getElementById("prompt-editor-text").value || "";
	const targetId = currentEditorTarget === "docs" ? "c-docs" : "c-prompt";
	document.getElementById(targetId).value = txt;
	closePromptEditor();
}
function initPromptSuggestions() {
	const sel = document.getElementById("prompt-suggestion-select");
	if (!sel) return;
	sel.innerHTML = promptSuggestions
		.map((s, i) => `<option value="${i}">${escapeHtml(s.name)}</option>`)
		.join("");
	sel.onchange = updateSuggestionPreview;
	updateSuggestionPreview();
}
function updateSuggestionPreview() {
	const sel = document.getElementById("prompt-suggestion-select");
	const idx = parseInt(sel.value || "0", 10);
	const item = promptSuggestions[idx] || promptSuggestions[0];
	document.getElementById("prompt-suggestion-preview").value = item
		? item.text
		: "";
	const nameInput = document.getElementById("prompt-suggestion-name");
	if (nameInput && item) nameInput.value = item.name || "";
}
function insertSuggestion() {
	const sel = document.getElementById("prompt-suggestion-select");
	const idx = parseInt(sel.value || "0", 10);
	const item = promptSuggestions[idx];
	if (!item) return;
	const el = document.getElementById("prompt-editor-text");
	const cur = el.value || "";
	el.value = cur ? `${cur}\n\n${item.text}` : item.text;
}
function replaceWithSuggestion() {
	const sel = document.getElementById("prompt-suggestion-select");
	const idx = parseInt(sel.value || "0", 10);
	const item = promptSuggestions[idx];
	if (!item) return;
	document.getElementById("prompt-editor-text").value = item.text;
}
async function loadPromptSuggestions() {
	try {
		const res = await fetch("/api/settings");
		if (!res.ok) throw new Error("HTTP " + res.status);
		const settings = await res.json();
		if (settings.error) throw new Error(settings.error);
		const raw = (settings.items || {}).PROMPT_SUGGESTIONS_JSON || "";
		if (!raw) {
			promptSuggestions = [...DEFAULT_PROMPT_SUGGESTIONS];
		} else {
			try {
				const parsed = JSON.parse(raw);
				promptSuggestions =
					Array.isArray(parsed) && parsed.length
						? parsed
						: [...DEFAULT_PROMPT_SUGGESTIONS];
			} catch (e) {
				console.warn("Failed to parse PROMPT_SUGGESTIONS_JSON:", e);
				promptSuggestions = [...DEFAULT_PROMPT_SUGGESTIONS];
			}
		}
	} catch (e) {
		console.warn("loadPromptSuggestions error:", e);
		promptSuggestions = [...DEFAULT_PROMPT_SUGGESTIONS];
	}
	initPromptSuggestions();
}
async function persistPromptSuggestions() {
	try {
		const res = await fetch("/api/settings", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({
				items: { PROMPT_SUGGESTIONS_JSON: JSON.stringify(promptSuggestions) },
			}),
		});
		if (!res.ok) console.warn("persistPromptSuggestions HTTP", res.status);
	} catch (e) {
		console.warn("persistPromptSuggestions error:", e);
	}
}
function newPromptSuggestion() {
	promptSuggestions.push({
		name: `Suggestion ${promptSuggestions.length + 1}`,
		text: "",
	});
	initPromptSuggestions();
	const sel = document.getElementById("prompt-suggestion-select");
	sel.value = String(promptSuggestions.length - 1);
	updateSuggestionPreview();
}
async function savePromptSuggestion() {
	const sel = document.getElementById("prompt-suggestion-select");
	const idx = parseInt(sel.value || "0", 10);
	const name =
		(document.getElementById("prompt-suggestion-name").value || "").trim() ||
		`Suggestion ${idx + 1}`;
	const text = document.getElementById("prompt-suggestion-preview").value || "";
	if (!promptSuggestions[idx]) promptSuggestions[idx] = { name, text };
	promptSuggestions[idx].name = name;
	promptSuggestions[idx].text = text;
	await persistPromptSuggestions();
	initPromptSuggestions();
	sel.value = String(idx);
	updateSuggestionPreview();
}
async function deletePromptSuggestion() {
	if (promptSuggestions.length <= 1) return;
	const sel = document.getElementById("prompt-suggestion-select");
	const idx = parseInt(sel.value || "0", 10);
	promptSuggestions.splice(idx, 1);
	await persistPromptSuggestions();
	initPromptSuggestions();
}
let improvingPrompt = false;
async function improvePromptWithAI(btn) {
	if (improvingPrompt) return;
	const promptText = (
		document.getElementById("prompt-editor-text").value || ""
	).trim();
	if (!promptText) return;
	const model = (
		document.getElementById("prompt-or-model").value || "openrouter/auto"
	).trim();
	const improveInstruction =
		(
			document.getElementById("prompt-improve-instruction").value || ""
		).trim() || DEFAULT_IMPROVE_INSTRUCTION;
	localStorage.setItem("ac_prompt_improve_instruction", improveInstruction);
	const status = document.getElementById("ctrl-status");
	improvingPrompt = true;
	if (btn) {
		btn.disabled = true;
		btn.dataset.prevText = btn.textContent;
		btn.textContent = "IMPROVING...";
	}
	status.textContent = "Improving prompt via OpenRouter...";
	try {
		const res = await fetch("/api/prompt/improve", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({
				prompt: promptText,
				model,
				improve_instruction: improveInstruction,
			}),
		});
		if (!res.ok) {
			const text = await res.text();
			throw new Error("HTTP " + res.status + " — " + text.slice(0, 200));
		}
		const data = await res.json();
		if (data.error) {
			status.textContent = "Prompt improve error: " + data.error;
			return;
		}
		const improved = data.improved_prompt || "";
		if (!improved) {
			status.textContent = "Prompt improve returned empty content";
			return;
		}
		document.getElementById("prompt-editor-text").value = improved;
		document.getElementById("prompt-suggestion-preview").value = improved;
		const sel = document.getElementById("prompt-suggestion-select");
		const idx = parseInt(sel.value || "0", 10);
		const baseName = (
			document.getElementById("prompt-suggestion-name").value ||
			promptSuggestions[idx]?.name ||
			"Improved"
		).trim();
		const name = baseName.includes("Improved")
			? baseName
			: `${baseName} (Improved)`;
		if (!promptSuggestions[idx])
			promptSuggestions[idx] = { name, text: improved };
		promptSuggestions[idx].name = name;
		promptSuggestions[idx].text = improved;
		await persistPromptSuggestions();
		initPromptSuggestions();
		sel.value = String(Math.max(0, idx));
		updateSuggestionPreview();
		status.textContent = "Prompt improved and saved";
	} catch (e) {
		console.warn("improvePromptWithAI error:", e);
		status.textContent = "Prompt improve failed: " + e.message;
	} finally {
		improvingPrompt = false;
		if (btn) {
			btn.disabled = false;
			btn.textContent = btn.dataset.prevText || "IMPROVE (AI)";
		}
	}
}
async function loadPromptLibrary() {
	const list = document.getElementById("prompt-library-list");
	if (!list) return;
	try {
		const res = await fetch("/api/prompts");
		if (!res.ok) throw new Error("HTTP " + res.status);
		const data = await res.json();
		if (data.error) throw new Error(data.error);
		promptLibrary = data.items || [];
		if (!promptLibrary.length) {
			list.innerHTML = '<div class="ctrl-mini">No prompt files</div>';
			return;
		}
		list.innerHTML = promptLibrary
			.map(
				(p, i) => `
          <div class="prompt-list-item ${selectedPromptLibraryIdx === i ? "active" : ""}" onclick="usePromptLibraryItem(${i})">
            <div style="font-weight:700">${escapeHtml(p.name)}</div>
            <div class="ctrl-mini">${escapeHtml(p.path)}</div>
          </div>
        `,
			)
			.join("");
	} catch (e) {
		console.warn("loadPromptLibrary error:", e);
		list.innerHTML =
			'<div class="ctrl-mini" style="color:var(--error)">Failed to load prompts</div>';
	}
}
async function usePromptLibraryItem(idx) {
	const item = promptLibrary[idx];
	if (!item) return;
	selectedPromptLibraryIdx = idx;
	document.getElementById("prompt-editor-text").value = item.content || "";
	document.getElementById("ctrl-status").textContent =
		"Prompt loaded from: " + item.name;
	await loadPromptLibrary();
}
function onLaunchdModeChange() {
	const mode = document.getElementById("c-launchd-mode").value;
	const row = document.getElementById("row-cron-expression");
	row.style.display = mode === "cron" ? "block" : "none";
	if (mode === "cron") onCronExpressionChange();
}

function onCronExpressionChange() {
	const el = document.getElementById("c-cron-expression");
	const hint = document.getElementById("hint-cron-expression");
	const val = el.value.trim();
	const mode = document.getElementById("c-launchd-mode").value;
	if (mode !== "cron" || !val) {
		hint.textContent = "";
		el.classList.remove("error");
		return;
	}
	const err = validateCronExpression(val);
	if (err) {
		hint.textContent = "⚠ " + err;
		hint.style.color = "#ef4444";
		el.classList.add("error");
	} else {
		hint.textContent = "✓ Valid cron expression";
		hint.style.color = "#22c55e";
		el.classList.remove("error");
	}
}
function onTaskSourceTypeChange() {
	const type = document.getElementById("c-task-source-type").value || "local";
	document.getElementById("row-task-source-local").style.display =
		type === "local" ? "block" : "none";
	document.getElementById("row-task-source-github").style.display =
		type === "github" ? "block" : "none";
	document.getElementById("row-task-source-linear").style.display =
		type === "linear" ? "block" : "none";
}

function setWorkingDirValue(value) {
	const select = document.getElementById("c-working-dir");
	ensureOption(select, value);
	select.value = value || ".";
	checkGitPanelVisibility();
	refreshAgentDocs();
}

async function loadCliTools() {
	try {
		const res = await fetch("/api/settings/cli-tools");
		const data = await res.json();
		availableCliTools = data.items || [];
		const select = document.getElementById("c-cli-tool");
		const currentVal = select.value;
		select.innerHTML = "";
		for (const t of availableCliTools) {
			const opt = document.createElement("option");
			opt.value = t.id;
			opt.textContent = t.name || t.id;
			select.appendChild(opt);
		}
		if (currentVal && availableCliTools.some((t) => t.id === currentVal)) {
			select.value = currentVal;
		} else if (availableCliTools.length > 0) {
			select.value = availableCliTools[0].id;
		}
	} catch (e) {
		console.error("Failed to load CLI tools", e);
	}
}

async function fetchCliStatus() {
	const container = document.getElementById("cli-status-list");
	if (!container) return;
	container.innerHTML = `<div class="no-proc">${t("checking_clis")}</div>`;
	try {
		const res = await fetch("/api/cli-install/status");
		const data = await res.json();
		const items = data.items || [];
		if (items.length === 0) {
			container.innerHTML = `<div class="no-proc">${t("cli_tools_config")}</div>`;
			return;
		}
		container.innerHTML = items
			.map(
				(t) => `
			<div class="cli-status-row" data-tool-id="${t.id}">
				<span class="cli-name">${t.name || t.id}</span>
				${
					t.installed
						? `<span class="cli-badge cli-installed" title="${t.path || ""}">✓</span>`
						: `<button class="btn btn-tiny btn-install-cli" onclick="installCliTool('${t.id}', this)" data-i18n="install">${t("install")}</button>`
				}
			</div>`,
			)
			.join("");
	} catch (e) {
		container.innerHTML = `<div class="no-proc" style="color:var(--red)">${e.message}</div>`;
	}
}

async function installCliTool(toolId, btn) {
	if (!btn) return;
	const prev = btn.textContent;
	btn.textContent = t("installing");
	btn.disabled = true;
	try {
		const res = await fetch("/api/cli-install", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ tool_id: toolId }),
		});
		const data = await res.json();
		if (data.success) {
			btn.textContent = "✓";
			btn.classList.remove("btn-install-cli");
			btn.classList.add("cli-installed");
			btn.disabled = true;
		} else {
			btn.textContent = "✗";
			btn.title = data.error || "Install failed";
			btn.disabled = false;
			setTimeout(() => {
				btn.textContent = prev;
				btn.title = "";
			}, 3000);
		}
	} catch (e) {
		btn.textContent = "✗";
		btn.title = e.message;
		btn.disabled = false;
	}
}

async function defaultCliCommand(tool, model) {
	const m = (model || "").trim();
	const modelArg = m ? `-m ${m}` : "";
	try {
		const res = await fetch(
			"/api/resolve-cli-path?tool=" + encodeURIComponent(tool),
		);
		const data = await res.json();
		if (data.command) return data.command.replace("{model_arg}", modelArg);
		if (data.binary) {
			const tConfig = availableCliTools.find((t) => t.id === tool);
			if (tConfig && tConfig.default_command) {
				let cmd = tConfig.default_command;
				if (cmd.startsWith(tool + " "))
					cmd = `"${data.binary}" ` + cmd.substring(tool.length + 1);
				else if (cmd.includes(`| ${tool} `))
					cmd = cmd.replace(`| ${tool} `, `| "${data.binary}" `);
				else if (cmd.includes(`| opencode run`) && tool === "opencode")
					cmd = cmd.replace(`| opencode run`, `| "${data.binary}" run`);
				return cmd.replace("{model_arg}", modelArg);
			}
		}
	} catch (e) {
		console.warn("defaultCliCommand failed", e);
	}
	const tConfig = availableCliTools.find((t) => t.id === tool);
	if (tConfig && tConfig.default_command) {
		return tConfig.default_command.replace("{model_arg}", modelArg);
	}
	return `/bin/cat "{prompt_file}" | ${tool} exec ${modelArg || "-m {model}"} --sandbox danger-full-access --dangerously-bypass-approvals-and-sandbox -`;
}

function updateCliDocsLinks(tool) {
	const urls = {
		codex: "https://developers.openai.com/codex/cli/reference",
		opencode: "https://opencode.ai/docs/cli/",
		claude: "https://code.claude.com/docs/en/cli-reference",
		gemini: "https://geminicli.com/docs/reference/commands/",
		copilot:
			"https://docs.github.com/en/copilot/reference/copilot-cli-reference/cli-command-reference",
	};
	const url = urls[tool] || urls["codex"];
	const labelLink = document.getElementById("c-cli-command-label-link");
	if (labelLink) {
		labelLink.href = url;
		labelLink.textContent = (tool || "").toUpperCase() + " DOCS ↗";
	}
	const inputLink = document.getElementById("c-cli-command-input-link");
	if (inputLink) {
		inputLink.href = url;
		inputLink.textContent = (tool || "").toUpperCase() + " DOCS ↗";
	}
}

async function refreshCliCommand(force = false) {
	const provider = document.getElementById("c-provider").value;
	const tool = document.getElementById("c-cli-tool").value;
	const model = document.getElementById("c-model").value;
	const input = document.getElementById("c-cli-command");
	if (provider !== "cli") return;
	const generated = await defaultCliCommand(tool, model);
	if (force || !input.value.trim()) input.value = generated;
	validateCliBadge(tool);
	updateCliDocsLinks(tool);
}

async function updateModelSuggestions() {
	const provider = document.getElementById("c-provider").value;
	const tool = document.getElementById("c-cli-tool").value;
	const datalist = document.getElementById("c-model-list");
	if (!datalist) return;
	datalist.innerHTML = "";

	try {
		const res = await fetch(
			`/api/cli-models?tool=${encodeURIComponent(tool)}&provider=${encodeURIComponent(provider)}`,
		);
		const data = await res.json();
		const models = data.items || [];
		for (const m of models) {
			const opt = document.createElement("option");
			opt.value = m.value;
			opt.textContent = m.label;
			datalist.appendChild(opt);
		}
	} catch (e) {
		console.warn("Failed to load CLI models suggestions", e);
	}
}

// Bind event listeners for dropdown state/suggest changes
document.getElementById("c-provider").addEventListener("change", () => {
	updateModelSuggestions();
	refreshCliCommand(true);
});
document.getElementById("c-cli-tool").addEventListener("change", () => {
	updateModelSuggestions();
	refreshCliCommand(true);
});
document.getElementById("c-model").addEventListener("input", () => {
	refreshCliCommand(true);
});
document.getElementById("c-model").addEventListener("change", () => {
	refreshCliCommand(true);
});

const _cliBadgeCache = {};
async function validateCliBadge(tool) {
	const badge = document.getElementById("cli-badge");
	if (!badge || !tool) return;
	badge.textContent = "…";
	badge.style.background = "rgba(255,255,255,0.06)";
	badge.style.color = "var(--on-surface-muted)";
	badge.removeAttribute("title");
	if (_cliBadgeCache[tool]) {
		const c = _cliBadgeCache[tool];
		badge.textContent = c.found ? "✓ FOUND" : "✗ NOT FOUND";
		badge.style.background = c.found
			? "rgba(46,204,113,0.15)"
			: "rgba(231,76,60,0.15)";
		badge.style.color = c.found
			? "var(--emerald,#2ecc71)"
			: "var(--danger,#e74c3c)";
		badge.title = c.binary || "";
		return;
	}
	try {
		const res = await fetch(
			"/api/resolve-cli-path?tool=" + encodeURIComponent(tool),
		);
		const data = await res.json();
		const found = !!(data.binary && data.binary !== tool);
		_cliBadgeCache[tool] = { found, binary: data.binary || "" };
		badge.textContent = found ? "✓ FOUND" : "✗ NOT FOUND";
		badge.style.background = found
			? "rgba(46,204,113,0.15)"
			: "rgba(231,76,60,0.15)";
		badge.style.color = found
			? "var(--emerald,#2ecc71)"
			: "var(--danger,#e74c3c)";
		badge.title = data.binary || "binary not found in PATH";
	} catch (e) {
		console.warn("validateCliBadge fetch error for", tool, ":", e);
		badge.textContent = "? ERR";
		badge.style.color = "var(--gold,#f4a261)";
		badge.title = e.message;
	}
}

async function openFolderPicker(target, startPath = ".") {
	folderPickerState.open = true;
	folderPickerState.target = target;
	folderPickerState.path = startPath || ".";
	document.getElementById("folder-backdrop").classList.add("open");
	await renderFolderPicker(folderPickerState.path);
}

function closeFolderPicker() {
	folderPickerState.open = false;
	folderPickerState.target = null;
	document.getElementById("folder-backdrop").classList.remove("open");
}

async function renderFolderPicker(path) {
	const data = await browseDirs(path || ".");
	if (data.error) {
		document.getElementById("ctrl-status").textContent =
			"Folder error: " + data.error;
		return;
	}
	folderPickerState.path = data.path || path || ".";
	folderPickerState.parent = data.parent || null;
	document.getElementById("folder-current-path").textContent =
		folderPickerState.path || ".";
	const list = document.getElementById("folder-list");
	list.innerHTML = "";
	const head = document.createElement("div");
	head.className = "folder-item";
	head.style.cursor = "default";
	head.innerHTML = `
        <div class="folder-item-name">Current folder</div>
        <div class="folder-item-meta">${escapeHtml(data.path || ".")}</div>
      `;
	list.appendChild(head);

	const dirs = (data.items || []).filter((x) => x.is_dir);
	if (!dirs.length) {
		const empty = document.createElement("div");
		empty.className = "folder-empty";
		empty.textContent = "No subfolders found";
		list.appendChild(empty);
		return;
	}

	dirs.forEach((dir) => {
		const item = document.createElement("div");
		item.className = "folder-item";
		item.innerHTML = `
          <div>
            <div class="folder-item-name">${escapeHtml(dir.name)}</div>
            <div class="folder-item-meta">${escapeHtml(dir.path)}</div>
          </div>
          <div class="folder-item-meta">ENTER</div>
        `;
		item.onclick = () => renderFolderPicker(dir.path);
		list.appendChild(item);
	});
}

async function folderUp() {
	await renderFolderPicker(folderPickerState.parent || ".");
}

function selectCurrentFolder() {
	const path = folderPickerState.path || ".";
	if (folderPickerState.target === "working") {
		setWorkingDirValue(path);
		document.getElementById("ctrl-status").textContent =
			"Working dir selected: " + path;
	} else if (folderPickerState.target === "task") {
		document.getElementById("c-task-source-local").value = path;
		document.getElementById("ctrl-status").textContent =
			"Task source folder selected: " + path;
	} else if (folderPickerState.target === "clone-target") {
		document.getElementById("gp-folder-name").value = path;
		document.getElementById("ctrl-status").textContent =
			"Clone target directory selected: " + path;
	} else if (folderPickerState.target === "agent-git-target") {
		document.getElementById("c-git-target-dir").value = path;
		document.getElementById("ctrl-status").textContent =
			"Workspace folder selected: " + path;
	}
	closeFolderPicker();
}

async function loadCtrlAgents() {
	try {
		const res = await fetch("/api/agents");
		const data = await res.json();
		ctrlAgents = data.items || [];
	} catch (e) {
		console.warn("loadCtrlAgents fetch error:", e);
		ctrlAgents = [];
	}
	const list = document.getElementById("ctrl-agent-list");
	if (!ctrlAgents.length) {
		list.innerHTML = '<div class="ctrl-mini">No agents</div>';
		return;
	}
	list.innerHTML = ctrlAgents
		.map(
			(a) => `
        <div class="ctrl-list-item ${selectedAgentId === a.id ? "active" : ""}" onclick="selectAgent('${encodeURIComponent(a.id)}')">
          <div style="font-weight:700">${escapeHtml(a.id)}</div>
          <div class="ctrl-mini">${escapeHtml(a.role || "")} · ${escapeHtml(a.provider || "cli")}</div>
        </div>`,
		)
		.join("");
	if (!selectedAgentId) await selectAgent(ctrlAgents[0].id);
}

function _highlightAgentInList(id) {
	document.querySelectorAll(".ctrl-list-item").forEach((el) => {
		el.classList.toggle(
			"active",
			el.getAttribute("onclick")?.includes(encodeURIComponent(id)),
		);
	});
}

async function selectAgent(id) {
	id = decodeURIComponent(id);
	selectedAgentId = id;
	const a = ctrlAgents.find((x) => x.id === id);
	// Track for dossier re-open on control plane close
	if (document.getElementById("ctrl-backdrop").classList.contains("open")) {
		_lastEditedAgentId = id;
	}
	if (!a) return;
	document.getElementById("c-id").value = a.id || "";
	document.getElementById("c-role").value = a.role || "";
	document.getElementById("c-provider").value = a.provider || "cli";
	document.getElementById("c-model").value = a.model || "";
	document.getElementById("c-timeout").value = String(a.timeout_seconds ?? 1200);
	const env = (a.runtime || {}).env || {};
	const cmd = env.AGENT_CLI_COMMAND || "";
	const cli = (
		env.AGENT_CLI_TOOL ||
		cmd.split(" ")[0] ||
		"codex"
	).toLowerCase();
	document.getElementById("c-cli-tool").value = [
		"codex",
		"claude",
		"gemini",
		"opencode",
		"copilot",
	].includes(cli)
		? cli
		: "codex";
	document.getElementById("c-cli-binary-path").value = a.cli_binary_path || "";
	document.getElementById("c-cli-command").value =
		cmd ||
		(await defaultCliCommand(
			document.getElementById("c-cli-tool").value,
			a.model || "",
		));
	const launchd = a.launchd || {};
	const taskSource = a.task_source || {};
	const taskSourceType = taskSource.type || "local";
	document.getElementById("c-launchd-mode").value = launchd.mode || "daemon";
	document.getElementById("c-cron-expression").value =
		launchd.cron_expression || "";
	document.getElementById("c-start-interval").value = String(
		a.start_interval_seconds || launchd.start_interval || "",
	);
	document.getElementById("c-label-prefix").value =
		launchd.label_prefix || "com.agentctrl";
	const gitConfig = a.git_config || {};
	document.getElementById("c-git-repo").value = gitConfig.repo || "";
	document.getElementById("c-git-branch").value = gitConfig.branch || "main";
	document.getElementById("c-git-target-dir").value =
		gitConfig.target_dir || "";
	document.getElementById("git-sync-status").textContent = "Ready";
	document.getElementById("git-sync-status").style.color =
		"var(--on-surface-muted)";
	const rt = a.runtime || {};
	await initWorkingDirOptions(rt.working_dir || a.id || ".");
	document.getElementById("c-task-source-type").value = taskSourceType;
	document.getElementById("c-task-source-local").value = taskSource.path || "";
	document.getElementById("c-task-source-github").value = taskSource.repo || "";
	document.getElementById("c-task-source-linear").value = taskSource.team || "";
	onTaskSourceTypeChange();
	document.getElementById("c-python-bin").value =
		rt.python_bin || "/usr/bin/python3";
	document.getElementById("c-runner-path").value = rt.runner_path || "";
	document.getElementById("c-run-without-tasks").checked =
		!!rt.run_without_tasks;
	onLaunchdModeChange();
	try {
		const p = await fetch("/api/agents/" + id + "/prompt").then((r) =>
			r.json(),
		);
		document.getElementById("c-prompt").value = p.prompt || "";
		document.getElementById("ctrl-prompt-path").textContent = p.path || "-";
	} catch (e) {
		console.warn("selectAgent prompt fetch error:", e);
		document.getElementById("c-prompt").value = "";
		document.getElementById("ctrl-prompt-path").textContent = "-";
	}
	try {
		const d = await fetch("/api/agents/" + id + "/docs").then((r) => r.json());
		document.getElementById("c-docs").value = d.docs || "";
		document.getElementById("ctrl-docs-path").textContent = d.path || "-";
	} catch (e) {
		console.warn("selectAgent docs fetch error:", e);
		document.getElementById("c-docs").value = "";
		document.getElementById("ctrl-docs-path").textContent = "-";
	}
	document.getElementById("ctrl-status").textContent = "Selected: " + id;
	_dossierId = id;
	await refreshAgentStates();
	renderCards();
	renderDesks();
	_highlightAgentInList(id);
	validateCliBadge(document.getElementById("c-cli-tool").value);
	updateCliDocsLinks(document.getElementById("c-cli-tool").value);
	updateModelSuggestions();
	checkGitPanelVisibility();
}

async function newAgentForm() {
	selectedAgentId = null;
	if (_dossierId !== null) {
		_dossierId = null;
		renderCards();
		renderDesks();
	}
	document.getElementById("c-id").value = "";
	document.getElementById("c-role").value = "";
	document.getElementById("c-provider").value = "cli";
	document.getElementById("c-cli-tool").value = "codex";
	document.getElementById("c-cli-binary-path").value = "";
	document.getElementById("c-cli-command").value = await defaultCliCommand(
		"codex",
		"",
	);
	document.getElementById("c-model").value = "";
	document.getElementById("c-timeout").value = "1200";
	document.getElementById("c-launchd-mode").value = "daemon";
	document.getElementById("c-cron-expression").value = "";
	document.getElementById("c-start-interval").value = "";
	document.getElementById("c-label-prefix").value = "com.agentctrl";
	await initWorkingDirOptions(".");
	document.getElementById("c-task-source-type").value = "local";
	document.getElementById("c-task-source-local").value = "";
	document.getElementById("c-task-source-github").value = "";
	document.getElementById("c-task-source-linear").value = "";
	onTaskSourceTypeChange();
	document.getElementById("c-python-bin").value = "/usr/bin/python3";
	document.getElementById("c-runner-path").value = "";
	document.getElementById("c-run-without-tasks").checked = false;
	onLaunchdModeChange();
	document.getElementById("c-git-repo").value = "";
	document.getElementById("c-git-branch").value = "main";
	document.getElementById("c-git-target-dir").value = "";
	document.getElementById("git-sync-status").textContent = "Ready";
	document.getElementById("git-sync-status").style.color =
		"var(--on-surface-muted)";
	document.getElementById("c-prompt").value = "";
	document.getElementById("c-docs").value = "";
	document.getElementById("ctrl-prompt-path").textContent = "-";
	document.getElementById("ctrl-docs-path").textContent = "-";
	document.getElementById("ctrl-status").textContent = "New agent form";
	updateCliDocsLinks("codex");
	updateModelSuggestions();
	checkGitPanelVisibility();
}

function clearFieldErrors() {
	document.querySelectorAll(".inline-error").forEach((e) => e.remove());
	document
		.querySelectorAll(".ctrl-input.error, .ctrl-select.error")
		.forEach((e) => e.classList.remove("error"));
}

function validateCronExpression(expr) {
	/* Replicates engine/cron.py validate() on the client side. */
	if (!expr) return "Cron expression is empty";
	const parts = expr.split(/\s+/);
	if (parts.length !== 5)
		return (
			"Cron expression must have exactly 5 fields, got " +
			parts.length +
			': "' +
			expr +
			'"'
		);
	const names = ["minute", "hour", "day-of-month", "month", "day-of-week"];
	const limits = [
		[0, 59],
		[0, 23],
		[1, 31],
		[1, 12],
		[0, 7],
	];
	for (let i = 0; i < 5; i++) {
		const err = _validateCronField(parts[i], limits[i][0], limits[i][1]);
		if (err) return "Invalid " + names[i] + " field '" + parts[i] + "': " + err;
	}
	return null;
}

function _validateCronField(raw, lo, hi) {
	if (raw === "*") return null;
	if (/^\*\/\d+$/.test(raw)) {
		const step = parseInt(raw.slice(2), 10);
		if (step < 1) return "step must be >= 1";
		return null;
	}
	if (/^[\d,\-]+$/.test(raw)) {
		for (const token of raw.split(",")) {
			if (token.includes("-")) {
				const [a, b] = token.split("-", 2);
				if (!/^\d+$/.test(a) || !/^\d+$/.test(b))
					return "invalid range '" + token + "'";
				const va = parseInt(a, 10),
					vb = parseInt(b, 10);
				if (va < lo || va > hi || vb < lo || vb > hi)
					return "value " + token + " out of range [" + lo + ", " + hi + "]";
			} else {
				if (!/^\d+$/.test(token)) return "invalid value '" + token + "'";
				const v = parseInt(token, 10);
				if (v < lo || v > hi)
					return "value " + v + " out of range [" + lo + ", " + hi + "]";
			}
		}
		return null;
	}
	return "unexpected characters";
}

function showFieldError(id, msg) {
	const el = document.getElementById(id);
	if (!el) return;
	el.classList.add("error");
	const err = document.createElement("div");
	err.className = "inline-error";
	err.style.color = "#ef4444";
	err.style.fontSize = "12px";
	err.style.marginTop = "4px";
	err.textContent = msg;
	el.parentNode.appendChild(err);
}

function buildPayload() {
	clearFieldErrors();
	let hasError = false;
	const id = document.getElementById("c-id").value.trim();
	const role = document.getElementById("c-role").value.trim();
	const provider = document.getElementById("c-provider").value;
	const cli_tool = document.getElementById("c-cli-tool").value;
	const cli_binary_path = document
		.getElementById("c-cli-binary-path")
		.value.trim();
	const cli_command = document.getElementById("c-cli-command").value.trim();
	const model = document.getElementById("c-model").value.trim();
	const launchdMode = document.getElementById("c-launchd-mode").value;
	const cronExpression = document
		.getElementById("c-cron-expression")
		.value.trim();
	const startInterval =
		parseInt(document.getElementById("c-start-interval").value || "0", 10) || 0;
	const labelPrefix =
		document.getElementById("c-label-prefix").value.trim() || "com.agentctrl";
	const workingDir =
		document.getElementById("c-working-dir").value.trim() || ".";
	const taskSourceType =
		document.getElementById("c-task-source-type").value || "local";
	const taskSourceLocal = document
		.getElementById("c-task-source-local")
		.value.trim();
	const taskSourceGithub = document
		.getElementById("c-task-source-github")
		.value.trim();
	const taskSourceLinear = document
		.getElementById("c-task-source-linear")
		.value.trim();
	const pythonBin =
		document.getElementById("c-python-bin").value.trim() || "/usr/bin/python3";
	const runnerPath = document.getElementById("c-runner-path").value.trim();
	const runWithoutTasks = !!document.getElementById("c-run-without-tasks")
		.checked;
	const prompt = document.getElementById("c-prompt").value;

	const gitRepo = document.getElementById("c-git-repo").value.trim();
	const gitBranch =
		document.getElementById("c-git-branch").value.trim() || "main";
	const gitTargetDir = document.getElementById("c-git-target-dir").value.trim();

	if (provider === "cli" && !cli_command.includes("{prompt_file}")) {
		showFieldError("c-cli-command", "CLI command must include {prompt_file}");
		hasError = true;
	}

	if (!id) {
		showFieldError("c-id", "Agent ID is required");
		hasError = true;
	}

	if (taskSourceType === "github" && !taskSourceGithub) {
		showFieldError(
			"c-task-source-github",
			"GitHub Repo is required when GitHub is selected",
		);
		hasError = true;
	}

	if (taskSourceType === "local" && !taskSourceLocal) {
		showFieldError(
			"c-task-source-local",
			"Local Task Dir is required when Local is selected",
		);
		hasError = true;
	}

	if (taskSourceType === "linear" && !taskSourceLinear) {
		showFieldError(
			"c-task-source-linear",
			"Linear Team ID is required when Linear is selected",
		);
		hasError = true;
	}

	if (launchdMode === "cron") {
		const cronErr = validateCronExpression(cronExpression);
		if (cronErr) {
			showFieldError("c-cron-expression", cronErr);
			hasError = true;
		}
	}

	if (hasError) {
		throw new Error(
			"Validation failed. Please check the fields marked in red.",
		);
	}
	const taskSource = { type: taskSourceType };
	if (taskSourceType === "local" && taskSourceLocal)
		taskSource.path = taskSourceLocal;
	if (taskSourceType === "github" && taskSourceGithub)
		taskSource.repo = taskSourceGithub;
	if (taskSourceType === "linear" && taskSourceLinear)
		taskSource.team = taskSourceLinear;
	const states =
		taskSourceType === "github"
			? {
					trigger: ["po-ready"],
					in_progress: "dev-in-progress",
					next_state: "dev-done",
					done_label: "dev-done",
					requeue_state: "po-ready",
				}
			: {};
	const timeoutSeconds =
		parseInt(document.getElementById("c-timeout").value, 10) || 1200;

	return {
		id,
		role,
		provider,
		cli_tool,
		cli_binary_path,
		cli_command,
		model,
		timeout_seconds: timeoutSeconds,
		prompt,
		instruction: prompt,
		task_source: taskSource,
		git_config: { repo: gitRepo, branch: gitBranch, target_dir: gitTargetDir },
		states,
		runtime: {
			working_dir: workingDir,
			python_bin: pythonBin,
			run_without_tasks: runWithoutTasks,
			...(runnerPath ? { runner_path: runnerPath } : {}),
			lock: `data/agents/${id || "agent"}/.run.lock`,
			log: `data/agents/${id || "agent"}/${id || "agent"}.log`,
			db: `data/agents/${id || "agent"}/state.db`,
			runner_path: runnerPath || "runner.py",
		},
		start_interval_seconds: startInterval,
		launchd: {
			mode: launchdMode,
			cron_expression: cronExpression,
			label_prefix: labelPrefix,
			start_interval: startInterval,
			keep_alive: launchdMode === "daemon",
		},
	};
}

async function saveAgent() {
	let payload;
	try {
		payload = buildPayload();
	} catch (e) {
		console.warn("saveAgent buildPayload error:", e);
		document.getElementById("ctrl-status").textContent =
			"Error: " + (e?.message || String(e));
		return;
	}
	const isUpdate = !!selectedAgentId;
	const url = isUpdate ? "/api/agents/" + selectedAgentId : "/api/agents";
	const method = isUpdate ? "PUT" : "POST";
	try {
		const res = await fetch(url, {
			method,
			headers: { "content-type": "application/json" },
			body: JSON.stringify(payload),
		});
		const data = await res.json();
		if (data.error) {
			document.getElementById("ctrl-status").textContent =
				"Error: " + data.error;
			return;
		}
		if (payload.prompt !== undefined) {
			await fetch(
				"/api/agents/" + (selectedAgentId || payload.id) + "/prompt",
				{
					method: "POST",
					headers: { "content-type": "application/json" },
					body: JSON.stringify({ prompt: payload.prompt }),
				},
			);
		}
		const docs = document.getElementById("c-docs").value;
		await fetch("/api/agents/" + (selectedAgentId || payload.id) + "/docs", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ docs }),
		});
		selectedAgentId = (data.agent || {}).id || payload.id;
		document.getElementById("ctrl-status").textContent =
			"Saved: " + selectedAgentId;
	} catch (e) {
		console.warn("saveAgent network error:", e);
		document.getElementById("ctrl-status").textContent =
			"Network error: " + (e?.message || String(e));
		return;
	}
	await loadCtrlAgents();
	if (selectedAgentId) await selectAgent(selectedAgentId);
	// Refresh agentData from API so main UI cards reflect changes immediately
	await refreshAgentStates();
	renderCards();
	renderDesks();
	if (_dossierId) {
		updateDossierData(_dossierId);
	}
}

async function refreshAgentStates() {
	try {
		const res = await fetch("/api/agents/states");
		const data = await res.json();
		if (Array.isArray(data)) agentData = data;
	} catch (e) {
		console.warn("refreshAgentStates error:", e);
	}
}

let availableSkills = [];
let _expandedSkill = null;
async function loadAvailableSkills() {
	const container = document.getElementById("c-skills-list");
	if (!container) return;
	try {
		const res = await fetch("/api/skills");
		const data = await res.json();
		availableSkills = data.items || [];
		renderSkillsList();
	} catch (e) {
		console.warn("loadAvailableSkills error:", e);
		container.innerHTML =
			'<span class="ctrl-mini" style="color:var(--error)">Failed to load skills.</span>';
	}
}
function renderSkillsList() {
	const container = document.getElementById("c-skills-list");
	if (!container) return;
	if (!availableSkills.length) {
		container.innerHTML =
			'<span class="ctrl-mini">No skills found in .agents/skills folders.</span>';
		return;
	}
	_expandedSkill = null;
	container.innerHTML = availableSkills
		.map(
			(s, i) => `
        <div class="skill-item ${_expandedSkill === s.name ? "expanded" : ""}" data-skill="${escapeHtml(s.name)}">
          <div class="skill-item-header" onclick="toggleSkillContent('${escapeHtml(s.name)}')">
            <svg class="skill-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <path d="M12 2l2.4 7.2H22l-6 4.8 2.4 7.2L12 16l-6.4 4.8L8 14l-6-4.8h7.6z"/>
            </svg>
            <div class="skill-item-body">
              <div class="skill-item-name">${escapeHtml(s.name)}</div>
              <div class="skill-item-desc">${escapeHtml(truncateSkillDesc(s.description || ""))}</div>
            </div>
            <svg class="skill-chevron" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M6 9l6 6 6-6"/>
            </svg>
          </div>
          <div class="skill-item-content">${renderSkillContent(s)}</div>
        </div>
        ${i < availableSkills.length - 1 ? '<div class="skill-divider"></div>' : ""}`,
		)
		.join("");
}
function toggleSkillContent(name) {
	const allItems = document.querySelectorAll(".skill-item");
	allItems.forEach((item) => {
		const isTarget = item.dataset.skill === name;
		if (isTarget) {
			item.classList.toggle("expanded");
		} else {
			item.classList.remove("expanded");
		}
		if (isTarget) {
			item.scrollIntoView({ behavior: "smooth", block: "nearest" });
		}
	});
}
function renderSkillContent(s) {
	if (!s.content) return '<div class="skill-content-empty">No content</div>';
	const html = marked.parse(s.content);
	return `<div class="skill-content-preview">${html}</div>`;
}
function truncateSkillDesc(text) {
	if (!text) return "";
	if (text.length <= 120) return text;
	return text.slice(0, 117) + "...";
}

async function deleteAgent() {
	if (!selectedAgentId) {
		document.getElementById("ctrl-status").textContent = "No agent selected.";
		return;
	}
	if (!confirm(t("confirm_delete_agent"))) return;
	const agentId = selectedAgentId;
	try {
		const res = await fetch("/api/agents/" + agentId, {
			method: "DELETE",
		});
		const data = await res.json();
		if (data.error) {
			document.getElementById("ctrl-status").textContent =
				"Error: " + data.error;
			return;
		}
		document.getElementById("ctrl-status").textContent =
			"✅ Deleted: " + agentId;
		if (_dossierId === agentId) {
			closeDossier();
		}
		selectedAgentId = null;
		await loadCtrlAgents();
		await refreshAgentStates();
		renderCards();
		renderDesks();
	} catch (e) {
		console.warn("deleteAgent error:", e);
		document.getElementById("ctrl-status").textContent =
			"Network error: " + (e?.message || String(e));
	}
}
async function deleteAgentFromDossier(id) {
	id = decodeURIComponent(id);
	if (!confirm(t("confirm_delete_agent"))) return;
	try {
		const res = await fetch("/api/agents/" + id, { method: "DELETE" });
		const data = await res.json();
		if (data.error) {
			alert("Error: " + data.error);
			return;
		}
		closeDossier();
		selectedAgentId = null;
		await loadCtrlAgents();
		await refreshAgentStates();
		renderCards();
		renderDesks();
	} catch (e) {
		alert("Network error: " + (e?.message || String(e)));
	}
}

async function duplicateAgent() {
	if (!selectedAgentId) return;
	const newId = prompt(
		"Enter new ID for duplicate:",
		selectedAgentId + "-copy",
	);
	if (!newId) return;
	try {
		const res = await fetch("/api/agents/" + selectedAgentId + "/duplicate", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ new_id: newId }),
		});
		const data = await res.json();
		if (data.error) {
			alert("Error: " + data.error);
			return;
		}
		document.getElementById("ctrl-status").textContent =
			"Duplicated: " + (data.id || "");
		await loadCtrlAgents();
		if (data.id) await selectAgent(data.id);
		await refreshAgentStates();
		renderCards();
		renderDesks();
	} catch (e) {
		console.warn("duplicateAgent error:", e);
		document.getElementById("ctrl-status").textContent =
			"Network error: " + (e?.message || String(e));
	}
}

async function loadCliToolsConfig() {
	const container = document.getElementById("ctrl-cli-tools-list");
	if (!container) return;
	container.innerHTML = "";
	try {
		const res = await fetch("/api/settings/cli-tools");
		const data = await res.json();
		const tools = data.items || [];
		for (const t of tools) {
			const div = document.createElement("div");
			div.className = "cli-tool-config-item";
			div.dataset.id = t.id;
			div.dataset.name = t.name || t.id;
			div.style =
				"display: flex; flex-direction: column; gap: 4px; padding-bottom: 8px; border-bottom: 1px solid rgba(255,255,255,0.05)";
			div.innerHTML = `
				<div style="font-weight: 700; font-size: 0.75rem; color: var(--primary);">${escapeHtml(t.name || t.id)}</div>
				<div style="display: flex; flex-direction: column; gap: 2px;">
					<span style="font-size: 0.6rem; color: var(--on-surface-muted);">Default Command:</span>
					<input class="ctrl-input cli-tool-default-cmd" style="font-size: 0.65rem;" value="${escapeHtml(t.default_command || "")}" />
				</div>
				<div style="display: flex; flex-direction: column; gap: 2px;">
					<span style="font-size: 0.6rem; color: var(--on-surface-muted);">Models Command:</span>
					<input class="ctrl-input cli-tool-models-cmd" style="font-size: 0.65rem;" placeholder="e.g. ${t.id} models" value="${escapeHtml(t.models_command || "")}" />
				</div>
			`;
			container.appendChild(div);
		}
	} catch (e) {
		console.warn("Failed to load CLI tools config", e);
	}
}

async function saveCliToolsConfig() {
	const container = document.getElementById("ctrl-cli-tools-list");
	if (!container) return;
	const items = [];
	container.querySelectorAll(".cli-tool-config-item").forEach((item) => {
		items.push({
			id: item.dataset.id,
			name: item.dataset.name,
			default_command: item.querySelector(".cli-tool-default-cmd").value.trim(),
			models_command: item.querySelector(".cli-tool-models-cmd").value.trim(),
		});
	});
	await fetch("/api/settings/cli-tools", {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({ items }),
	});
}

async function loadRuntimeConfig() {
	try {
		const settings = await fetch("/api/settings").then((r) => r.json());
		const secrets = await fetch("/api/secrets").then((r) => r.json());
		setKvRows(
			"ctrl-settings-list",
			settings.items || {},
			DEFAULT_RUNTIME_SETTINGS,
		);
		setKvRows(
			"ctrl-secrets-list",
			secrets.items || {},
			DEFAULT_RUNTIME_SECRETS,
		);
		await loadCliToolsConfig();
		document.getElementById("ctrl-status").textContent =
			"Runtime config loaded";
		await loadRuntimeInspector();
	} catch (e) {
		console.warn("loadRuntimeConfig error:", e);
		document.getElementById("ctrl-status").textContent =
			"Failed to load runtime config";
	}
}
async function saveRuntimeConfig() {
	try {
		const settings = kvRowsToObj("ctrl-settings-list");
		const secrets = kvRowsToObj("ctrl-secrets-list");
		await fetch("/api/settings", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ items: settings }),
		});
		await fetch("/api/secrets", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ items: secrets }),
		});
		await saveCliToolsConfig();
		document.getElementById("ctrl-status").textContent = "Runtime config saved";
	} catch (e) {
		console.warn("saveRuntimeConfig error:", e);
		document.getElementById("ctrl-status").textContent = "Config save error";
	}
}
async function testNotification() {
	try {
		const res = await fetch("/api/test/notification", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({}),
		});
		const data = await res.json();
		document.getElementById("ctrl-status").textContent = data.ok
			? "Notification sent"
			: "Notification error: " + data.error;
	} catch (e) {
		console.warn("testNotification fetch error:", e);
		document.getElementById("ctrl-status").textContent =
			"Notification error: " + e;
	}
}
async function loadRuntimeInspector(inline = false) {
	const box = inline
		? document.getElementById("ctrl-runtime-inspector-inline")
		: document.getElementById("runtime-inspector-pre");
	if (!box) return;
	box.innerHTML = '<div class="ctrl-mini">Loading...</div>';
	const data = await fetch("/api/runtime-inspector")
		.then((r) => r.json())
		.catch((e) => ({ error: String(e) }));
	if (data.error) {
		box.innerHTML = `<div class="ctrl-mini">Inspector error: ${escapeHtml(String(data.error))}</div>`;
		return;
	}
	const items = data.items || [];
	if (!items.length) {
		box.innerHTML = '<div class="ctrl-mini">No runtime data</div>';
		return;
	}
	box.innerHTML = items
		.map((a) => {
			const t = a.db?.tables || {};
			const dbError = a.db?.error;
			const events =
				(a.db?.last_events || [])
					.filter(Boolean)
					.map((e) => {
						const ts = (e.created_at || "").split("T")[1]?.slice(0, 8) || "";
						const tid = e.task_identifier || "-";
						const title = e.task_title || "";
						return `<div class="ins-event">[${escapeHtml(ts)}] ${escapeHtml(e.event_type)} · ${escapeHtml(tid)} ${escapeHtml(title)}</div>`;
					})
					.join("") || '<div class="ins-event">No events</div>';
			const lockContent = a.lock?.exists
				? escapeHtml(a.lock?.content || "")
				: "No lock file";
			const dbPill = dbError
				? `<span style="color:var(--danger)">DB ERROR</span>`
				: a.db?.exists
					? "DB OK"
					: "DB MISS";
			return `
          <div class="ins-card">
            <div class="ins-card-head">
              <div class="ins-card-title">${escapeHtml(a.id || "unknown")}</div>
              <div class="ins-pill">${dbPill}</div>
            </div>
            ${dbError ? `<div style="color:var(--danger);font-size:0.6rem;margin-bottom:6px">${escapeHtml(dbError)}</div>` : ""}
            <div class="ins-meta">DB: ${escapeHtml(a.db_path || "-")}</div>
            <div class="ins-meta">LOCK: ${escapeHtml(a.lock_path || "-")}</div>
            <div class="ins-kv">
              <div class="ins-kv-key">runs</div><div class="ins-kv-val">${escapeHtml(t.runs ?? "-")}</div>
              <div class="ins-kv-key">handoffs</div><div class="ins-kv-val">${escapeHtml(t.handoffs ?? "-")}</div>
              <div class="ins-kv-key">cooldowns</div><div class="ins-kv-val">${escapeHtml(t.cooldowns ?? "-")}</div>
              <div class="ins-kv-key">agent_events</div><div class="ins-kv-val">${escapeHtml(t.agent_events ?? "-")}</div>
              <div class="ins-kv-key">kv_store</div><div class="ins-kv-val">${escapeHtml(t.kv_store ?? "-")}</div>
            </div>
            <div class="ins-sub">Last Events</div>
            <div class="ins-events">${events}</div>
            <div class="ins-sub">Lock Content</div>
            <div class="ins-lock">${lockContent}</div>
          </div>
        `;
		})
		.join("");
}
async function browseDirs(path) {
	try {
		const q = path ? "?path=" + encodeURIComponent(path) : "";
		const res = await fetch("/api/fs/dirs" + q);
		return await res.json();
	} catch (e) {
		console.warn("browseDirs error:", e);
		return { error: String(e), items: [] };
	}
}
async function pickWorkingDir() {
	const cur = document.getElementById("c-working-dir").value.trim() || ".";
	await openFolderPicker("working", cur);
}
async function pickTaskSourceDir() {
	const cur =
		document.getElementById("c-task-source-local").value.trim() || ".";
	await openFolderPicker("task", cur);
}
function getCookie(name) {
	const value = `; ${document.cookie}`;
	const parts = value.split(`; ${name}=`);
	if (parts.length === 2) return parts.pop().split(";").shift();
	return null;
}

function updateGithubAuthUI() {
	const container = document.getElementById("github-auth-section");
	if (!container) return;

	const userCookie = getCookie("github_user");
	if (userCookie) {
		try {
			const decoded = decodeURIComponent(escape(atob(userCookie)));
			const user = JSON.parse(decoded);
			const avatarUrl = user.avatar || "assets/info-badge.svg";
			const name = user.name || user.login || "GitHub User";
			const login = user.login || "";

			container.innerHTML = `
            <div class="section-label">
              <svg width="12" height="12" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
                <path stroke-linecap="round" stroke-linejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
              </svg>
              GitHub Session
            </div>
            <div class="github-profile-container">
              <img class="github-avatar" src="${escapeHtml(avatarUrl)}" alt="${escapeHtml(login)}" />
              <div class="github-info">
                <div class="github-name">${escapeHtml(name)}</div>
                <div class="github-login">@${escapeHtml(login)}</div>
              </div>
              <a href="/auth/logout" class="github-logout-btn">Logout</a>
            </div>
          `;
			return;
		} catch (e) {
			console.error("Error parsing github_user cookie", e);
		}
	}

	container.innerHTML = `
        <div class="section-label">
          <svg width="12" height="12" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
            <path stroke-linecap="round" stroke-linejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
          </svg>
          Authentication
        </div>
        <a href="/auth/github" class="github-login-btn">
          <svg viewBox="0 0 16 16" version="1.1" aria-hidden="true">
            <path fill-rule="evenodd" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"></path>
          </svg>
          Login with GitHub
        </a>
      `;
}

async function syncGitRepo() {
	const agentId = document.getElementById("c-id").value.trim();
	const repo = document.getElementById("c-git-repo").value.trim();
	const branch = document.getElementById("c-git-branch").value.trim() || "main";
	const targetDir = document.getElementById("c-git-target-dir").value.trim();
	const statusEl = document.getElementById("git-sync-status");
	const btn = document.getElementById("btn-git-sync");

	if (!agentId) {
		alert("Please specify an Agent ID first.");
		return;
	}
	if (!repo) {
		alert("Please specify a Git Repository URL.");
		return;
	}

	statusEl.textContent = "Syncing...";
	statusEl.style.color = "var(--secondary)";
	btn.disabled = true;

	try {
		const res = await fetch("/api/git/clone-sync", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				agent_id: agentId,
				repo: repo,
				branch: branch,
				target_dir: targetDir,
			}),
		});
		const data = await res.json();
		if (data.ok) {
			statusEl.textContent = "Success!";
			statusEl.style.color = "var(--emerald)";
			const resolvedPath = data.resolved_path;
			await initWorkingDirOptions(resolvedPath);
			setWorkingDirValue(resolvedPath);
		} else {
			statusEl.textContent = "Error";
			statusEl.style.color = "var(--error)";
			alert("Git Sync Error: " + data.error);
		}
	} catch (e) {
		console.warn("syncClonedProject error:", e);
		statusEl.textContent = "Error";
		statusEl.style.color = "var(--error)";
		alert("Request failed: " + String(e));
	} finally {
		btn.disabled = false;
	}
}

async function loadGitProjects() {
	const container = document.getElementById("gp-list-container");
	if (!container) return;
	container.innerHTML =
		'<div style="font-size:0.65rem; color:var(--on-surface-muted);">Loading projects...</div>';

	try {
		const res = await fetch("/api/git/projects");
		const data = await res.json();
		if (data.ok && data.projects) {
			if (data.projects.length === 0) {
				container.innerHTML =
					'<div style="font-size:0.65rem; color:var(--on-surface-muted);">No Git projects registered yet. Use the form on the left to clone one.</div>';
				return;
			}
			container.innerHTML = data.projects
				.map(
					(p) => `
            <div style="padding:10px; background:rgba(23,32,44,0.4); border:1px solid rgba(129,236,255,0.15); border-radius:4px; margin-bottom:8px; display:flex; flex-direction:column; gap:4px; min-width:0;">
              <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
                <span style="font-family:var(--font-mono); font-size:0.75rem; font-weight:700; color:var(--primary); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(p.name)}</span>
                <span style="font-family:var(--font-mono); font-size:0.6rem; padding:2px 6px; background:rgba(129,236,255,0.1); border:1px solid rgba(129,236,255,0.2); border-radius:3px; color:var(--secondary);">${escapeHtml(p.branch)}</span>
              </div>
              <div style="font-size:0.6rem; color:var(--on-surface-muted); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">Repo: ${escapeHtml(p.repo)}</div>
              <div style="font-size:0.6rem; color:var(--on-surface-muted); font-family:var(--font-mono); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="${escapeHtml(p.path)}">Path: ${escapeHtml(p.path)}</div>
              <div style="margin-top:6px; display:flex; gap:8px; justify-content:flex-end;">
                <button class="btn btn-ghost" onclick="syncClonedProject('${encodeURIComponent(p.path)}', '${encodeURIComponent(p.repo)}', '${encodeURIComponent(p.branch)}')" style="padding:4px 8px; font-size:0.6rem; border-color:rgba(129,236,255,0.2);">
                  SYNC
                </button>
                <button class="btn btn-ghost" onclick="deleteClonedProject('${encodeURIComponent(p.path)}')" style="padding:4px 8px; font-size:0.6rem; border-color:rgba(255,107,107,0.2); color:var(--error);">
                  DELETE
                </button>
              </div>
            </div>
          `,
				)
				.join("");
		} else {
			container.innerHTML = `<div style="font-size:0.65rem; color:var(--error);">Error: ${escapeHtml(data.error)}</div>`;
		}
	} catch (e) {
		console.warn("loadGitProjects error:", e);
		container.innerHTML = `<div style="font-size:0.65rem; color:var(--error);">Failed to fetch: ${escapeHtml(String(e))}</div>`;
	}
}

async function loadGitHubReposBrowser() {
	const fallbackContainer = document.getElementById(
		"git-github-repos-fallback",
	);
	const datalist = document.getElementById("github-repos-list");
	const loading = document.getElementById("git-github-repos-loading");

	const userCookie = getCookie("github_user");
	if (!userCookie) {
		if (fallbackContainer) fallbackContainer.style.display = "block";
		if (loading) loading.style.display = "none";
		return;
	}

	try {
		const user = JSON.parse(atob(userCookie));
		const token = user.access_token;
		const login = user.login || "";
		if (!token) {
			if (fallbackContainer) fallbackContainer.style.display = "block";
			if (loading) loading.style.display = "none";
			return;
		}

		const cacheKey = "github_repos_" + login;
		const cacheTTL = 15 * 60 * 1000;
		const cachedRaw = localStorage.getItem(cacheKey);
		if (cachedRaw) {
			try {
				const cached = JSON.parse(cachedRaw);
				if (Date.now() - cached.ts < cacheTTL && cached.repos) {
					if (fallbackContainer) fallbackContainer.style.display = "none";
					if (loading) loading.style.display = "none";
					datalist.innerHTML = "";
					cached.repos.forEach((repo) => {
						const opt = document.createElement("option");
						opt.value = repo.clone_url;
						opt.label = repo.full_name + (repo.private ? " (Private)" : "");
						datalist.appendChild(opt);
					});
					return;
				}
			} catch (_) {}
		}

		if (fallbackContainer) fallbackContainer.style.display = "none";
		if (loading) loading.style.display = "block";

		const res = await fetch(
			"https://api.github.com/user/repos?per_page=100&sort=updated",
			{
				headers: {
					Authorization: "Bearer " + token,
					Accept: "application/vnd.github+json",
				},
			},
		);

		if (!res.ok)
			throw new Error("GitHub API responded with status " + res.status);

		const repos = await res.json();
		if (loading) loading.style.display = "none";
		datalist.innerHTML = "";

		const cacheData = repos.map((r) => ({
			clone_url: r.clone_url,
			full_name: r.full_name,
			private: r.private,
		}));
		localStorage.setItem(
			cacheKey,
			JSON.stringify({ ts: Date.now(), repos: cacheData }),
		);

		repos.forEach((repo) => {
			const opt = document.createElement("option");
			opt.value = repo.clone_url;
			opt.label = repo.full_name + (repo.private ? " (Private)" : "");
			datalist.appendChild(opt);
		});
	} catch (e) {
		console.error("Failed to load user repositories", e);
		if (loading) loading.style.display = "none";
		if (fallbackContainer) {
			fallbackContainer.style.display = "block";
			fallbackContainer.innerHTML = `⚠️ <em>Failed to load GitHub repos: ${escapeHtml(e.message)}</em>`;
		}
	}
}

function onRepoUrlInput(url) {
	if (!url) return;
	let name = url.trim().split("/").pop();
	if (name.endsWith(".git")) {
		name = name.slice(0, -4);
	}
	name = name.replace(/[^a-zA-Z0-9_\-]/g, "");
	if (name) {
		const branch = document.getElementById("gp-branch").value.trim() || "main";
		const parentInput = document.getElementById("git-projects-parent-path");
		const parent = parentInput ? parentInput.value.trim() : ".";
		const separator = parent && !parent.endsWith("/") ? "/" : "";
		document.getElementById("gp-folder-name").value =
			`${parent}${separator}${name}-${branch}`;
	}
}

async function cloneGitProject() {
	const repo = document.getElementById("gp-repo-url").value.trim();
	const branch = document.getElementById("gp-branch").value.trim() || "main";
	const path = document.getElementById("gp-folder-name").value.trim();
	const statusEl = document.getElementById("gp-clone-status");
	const btn = document.getElementById("btn-gp-clone");

	if (!repo || !path) {
		alert("Please fill out both Repository URL and Target Directory.");
		return;
	}

	statusEl.textContent = "Cloning project...";
	statusEl.style.color = "var(--secondary)";
	btn.disabled = true;

	try {
		const res = await fetch("/api/git/projects", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ repo, branch, path }),
		});
		const data = await res.json();
		if (data.ok) {
			statusEl.textContent = "Project Cloned Successfully!";
			statusEl.style.color = "var(--emerald)";
			document.getElementById("gp-repo-url").value = "";
			document.getElementById("gp-folder-name").value = "";
			await loadGitProjects();

			const activeWorkingDir = document.getElementById("c-working-dir").value;
			await initWorkingDirOptions(activeWorkingDir);
		} else {
			statusEl.textContent = "Clone Error";
			statusEl.style.color = "var(--error)";
			alert("Failed to clone project: " + data.error);
		}
	} catch (e) {
		console.warn("cloneGitProject error:", e);
		statusEl.textContent = "Request Failed";
		statusEl.style.color = "var(--error)";
		alert("Request failed: " + String(e));
	} finally {
		btn.disabled = false;
	}
}

async function syncClonedProject(path, repo, branch) {
	if (
		!confirm(`Sync project at "${path}" by pulling latest changes from remote?`)
	)
		return;

	try {
		const res = await fetch("/api/git/projects", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ repo, branch, path }),
		});
		const data = await res.json();
		if (data.ok) {
			alert(`Project synchronized successfully!`);
			await loadGitProjects();
		} else {
			alert("Sync failed: " + data.error);
		}
	} catch (e) {
		console.warn("syncClonedProject request error:", e);
		alert("Request failed: " + String(e));
	}
}

async function deleteClonedProject(path) {
	if (
		!confirm(
			`Are you sure you want to delete project at "${path}"? This will permanently delete the folder from disk!`,
		)
	)
		return;

	try {
		const res = await fetch(
			`/api/git/projects?path=${encodeURIComponent(path)}`,
			{
				method: "DELETE",
			},
		);
		const data = await res.json();
		if (data.ok) {
			alert(`Project deleted successfully.`);
			await loadGitProjects();

			const activeWorkingDir = document.getElementById("c-working-dir").value;
			await initWorkingDirOptions(activeWorkingDir);
		} else {
			alert("Delete failed: " + data.error);
		}
	} catch (e) {
		console.warn("deleteClonedProject error:", e);
		alert("Request failed: " + String(e));
	}
}

// ── HOOK MANAGEMENT UI ─────────────────────────────

async function openHooks() {
	const select = document.getElementById("hooks-agent-select");
	if (select) {
		let agents = [];
		try {
			const res = await fetch("/api/agents");
			const data = await res.json();
			agents = data.items || [];
		} catch (_) {}
		select.innerHTML =
			`<option value="">All Agents</option>` +
			agents.map((a) => `<option value="${escapeHtml(a.id)}">${escapeHtml(a.id)}</option>`).join("");
	}
	document.getElementById("hooks-backdrop").classList.add("open");
	await loadHooks();
}

function closeHooks() {
	document.getElementById("hooks-backdrop").classList.remove("open");
	cancelHookForm();
}

async function loadHooks() {
	const select = document.getElementById("hooks-agent-select");
	const agentId = select ? select.value : "";
	const url = agentId ? `/api/hooks?agent_id=${encodeURIComponent(agentId)}` : "/api/hooks";
	try {
		const res = await fetch(url);
		const data = await res.json();
		hookList = data.items || [];
	} catch (e) {
		console.error("Failed to load hooks:", e);
		hookList = [];
	}
	renderHooks();
}

function renderHooks() {
	const container = document.getElementById("hooks-list");
	if (!container) return;
	if (hookList.length === 0) {
		container.innerHTML = `<div class="hooks-empty">No hooks configured.</div>`;
		return;
	}
	cancelHookForm();
	container.innerHTML = hookList.map((hook) => {
		const trigger = hook.trigger || "pre";
		const hookType = hook.hook_type || hook.type || "command";
		const enabled = hook.enabled !== false;
		const cmd = hook.command || hook.url || "";
		const timeout = hook.timeout || 30;
		const webhookClass = hookType === "webhook" ? " webhook" : "";
		const agentLabel = hook.agent_id || "—";
		return `
			<div class="hook-item" data-id="${hook.id}">
				<div class="hook-header" onclick="toggleHookBody(this)">
					<span class="hook-id">${hook.id}</span>
					<span class="hook-agent-label" title="${agentLabel}">${agentLabel}</span>
					<span class="hook-trigger-badge trigger-${trigger}">${trigger}</span>
					<span class="hook-type-badge${webhookClass}">${hookType}</span>
					<span class="hook-enabled-dot ${enabled ? "on" : "off"}"></span>
					<span class="hook-chevron">&#x25BC;</span>
				</div>
				<div class="hook-body" style="display:none;">
					<div class="hook-body-detail"><strong>Command / URL</strong><code>${cmd || "—"}</code></div>
					<div class="hook-body-detail"><strong>Timeout</strong><span>${timeout}s</span></div>
					<div class="hook-body-detail"><strong>Abort on fail</strong><span>${hook.abort_on_fail ? "Yes" : "No"}</span></div>
					<div class="hook-body-actions">
						<button class="btn btn-ghost" onclick="showHookForm(getHookData('${hook.id}'))">Edit</button>
						<button class="btn btn-danger" onclick="deleteHook('${hook.id}')">Delete</button>
					</div>
				</div>
			</div>`;
	}).join("");
}

function toggleHookBody(el) {
	const item = el.closest(".hook-item");
	if (!item) return;
	const body = item.querySelector(".hook-body");
	const chevron = item.querySelector(".hook-chevron");
	if (body.style.display === "none") {
		body.style.display = "block";
		chevron.style.transform = "rotate(180deg)";
	} else {
		body.style.display = "none";
		chevron.style.transform = "rotate(0deg)";
	}
}

function getHookData(id) {
	return hookList.find((h) => h.id === id) || {};
}

function showHookForm(hook) {
	const container = document.getElementById("hook-form-container");
	if (!container) return;
	const isEdit = !!hook.id;
	const hookType = hook.hook_type || hook.type || "command";
	const agentSelect = document.getElementById("hooks-agent-select");
	const selectedAgent = hook.agent_id || (agentSelect && agentSelect.value) || "";
	container.innerHTML = `
		<div class="hook-form-title">${isEdit ? "✏ Edit Hook" : "➕ New Hook"}</div>
		<div class="hook-form-grid">
			<input type="hidden" id="hook-form-id" value="${hook.id || ""}" />
			<div class="hook-form-field">
				<label>Agent ID</label>
				<input type="text" id="hook-form-agent-id" value="${selectedAgent}" required placeholder="e.g. dev" />
			</div>
			<div class="hook-form-field">
				<label>Trigger</label>
				<select id="hook-form-trigger">
					<option value="pre" ${hook.trigger === "pre" ? "selected" : ""}>pre</option>
					<option value="post" ${hook.trigger === "post" ? "selected" : ""}>post</option>
					<option value="error" ${hook.trigger === "error" ? "selected" : ""}>error</option>
					<option value="watch" ${hook.trigger === "watch" ? "selected" : ""}>watch</option>
				</select>
			</div>
			<div class="hook-form-field">
				<label>Type</label>
				<select id="hook-form-type" onchange="onHookTypeChange()">
					<option value="command" ${hookType === "command" ? "selected" : ""}>command</option>
					<option value="webhook" ${hookType === "webhook" ? "selected" : ""}>webhook</option>
				</select>
			</div>
			<div class="hook-form-field">
				<label>Timeout (s)</label>
				<input type="number" id="hook-form-timeout" value="${hook.timeout || 30}" min="1" />
			</div>
			<div class="hook-form-field full-width" id="hook-form-command-row" style="${hookType === "command" ? "" : "display:none;"}">
				<label>Command</label>
				<textarea id="hook-form-command" rows="3" placeholder="e.g. /bin/sh -lc 'echo hook fired'">${hook.command || ""}</textarea>
			</div>
			<div class="hook-form-field full-width" id="hook-form-url-row" style="${hookType === "webhook" ? "" : "display:none;"}">
				<label>URL</label>
				<input type="text" id="hook-form-url" value="${hook.url || ""}" placeholder="https://example.com/hook" />
			</div>
			<div class="hook-form-field">
				<div class="hook-form-check">
					<input type="checkbox" id="hook-form-enabled" ${hook.enabled !== false ? "checked" : ""} />
					<label for="hook-form-enabled">Enabled</label>
				</div>
			</div>
			<div class="hook-form-field">
				<div class="hook-form-check">
					<input type="checkbox" id="hook-form-abort" ${hook.abort_on_fail ? "checked" : ""} />
					<label for="hook-form-abort">Abort on fail</label>
				</div>
			</div>
		</div>
		<div class="hook-form-actions">
			<button class="btn btn-primary" onclick="saveHook()">Save</button>
			<button class="btn btn-ghost" onclick="cancelHookForm()">Cancel</button>
		</div>`;
	container.classList.add("open");
}

function cancelHookForm() {
	const container = document.getElementById("hook-form-container");
	if (container) container.classList.remove("open");
}

function onHookTypeChange() {
	const type = document.getElementById("hook-form-type").value;
	const cmdRow = document.getElementById("hook-form-command-row");
	const urlRow = document.getElementById("hook-form-url-row");
	if (cmdRow) cmdRow.style.display = type === "command" ? "" : "none";
	if (urlRow) urlRow.style.display = type === "webhook" ? "" : "none";
}

async function saveHook() {
	const id = document.getElementById("hook-form-id").value;
	const hookType = document.getElementById("hook-form-type").value;
	const payload = {
		agent_id: document.getElementById("hook-form-agent-id").value,
		trigger: document.getElementById("hook-form-trigger").value,
		hook_type: hookType,
		timeout: parseInt(document.getElementById("hook-form-timeout").value, 10) || 30,
		enabled: document.getElementById("hook-form-enabled").checked,
		abort_on_fail: document.getElementById("hook-form-abort").checked,
	};
	if (hookType === "command") {
		payload.command = document.getElementById("hook-form-command").value;
	} else {
		payload.url = document.getElementById("hook-form-url").value;
	}
	try {
		const url = id ? `/api/hooks/${encodeURIComponent(id)}` : "/api/hooks";
		const method = id ? "PUT" : "POST";
		const res = await fetch(url, {
			method,
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(payload),
		});
		const data = await res.json();
		if (data.ok || data.id) {
			cancelHookForm();
			await loadHooks();
		} else {
			alert("Save failed: " + (data.error || "unknown error"));
		}
	} catch (e) {
		console.error("saveHook error:", e);
		alert("Request failed: " + String(e));
	}
}

async function deleteHook(id) {
	if (!confirm("Delete this hook?")) return;
	try {
		const res = await fetch(`/api/hooks/${encodeURIComponent(id)}`, { method: "DELETE" });
		const data = await res.json();
		if (data.ok) {
			await loadHooks();
		} else {
			alert("Delete failed: " + (data.error || "unknown error"));
		}
	} catch (e) {
		console.error("deleteHook error:", e);
		alert("Request failed: " + String(e));
	}
}

updateGithubAuthUI();
setLanguage(getLocale());
