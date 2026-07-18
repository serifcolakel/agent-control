# Social Media Posts — Agent Control

---

## LinkedIn (Türkçe) — Agent Control

"Yeni bir task geldi — incele, CLI'ı aç, prompt'u yaz, bitmesini bekle, developer review yap, testleri çalıştır, merge'le..."

Bu döngüyü her gün 5-10 kere tekrarlıyorsanız, aslında sıkıcı işi sizin yerinize yapacak bir araca ihtiyacınız var demektir. 🤖

**Agent Control, bu düşünceden çıktı.** CLI tabanlı AI kodlama araçlarını (Claude Code, Codex, OpenCode, Gemini, Copilot) otonom bir yazılım ekibine dönüştüren bir orchestrasyon motoru.

**Nasıl çalışıyor?**

Şu an elle yaptığınız işi otomatize ediyor:

1. **Task gelir** — Agent kendi label'ını (ör. `ai-backend`) GitHub Issues/Local'da tarar
2. **CLI'ı açar** — Provider bridge sayesinde Codex/Claude/OpenCode'u otomatik başlatır
3. **Prompt'u yazar** — Task context + memory + instruction + skills + mcp ile hazır prompt oluşturur
4. **Bekler** — Timeout + signal handling ile çalışmayı izler
5. **Review yapar** — Sonucu analiz eder, hata/kota durumlarını ayırt eder
6. **Testleri çalıştırır** — Varsa testleri koşturur, yoksa kod geçiştirir
7. **Merge'ler** — Bir sonraki agent'a devreder veya pipeline'ı ilerletir

**Aradaki fark:** Siz bu döngüyü günde 10 kere elle yaparken, Agent Control 7/24 hiç durmadan yapıyor. Ve her adımda insan onayı isteyebiliyor.

**Ama bunun için CLI'larınızın önceden organize edilmiş olması gerekiyor.** AGENTS.md, skill'ler, kullanılan MCP'ler ve erişimleri, `rtk` gibi extra tool'lar, codebase memory gibi yapılandırmaların hazır olması lazım. Agent Control bu yapıyı alıp otomatize ediyor — sıfırdan sihir yapmıyor, var olan düzeni vites büyütüyor.

Yaklaşık 2 aydır üzerinde çalıştığım bu projeyi açık kaynak olarak yayınladım:

🔗 **GitHub**: https://github.com/serifcolakel/agent-control

#AgentControl #OpenSource #AIAgents #GoLang #ReactNative #Expo #DevTools #ClaudeCode #Codex #OpenCode #GitHub

---

## LinkedIn (English) — Agent Control

"A new task came in — review it, open the CLI, write the prompt, wait for it to finish, do a developer review, run the tests, merge..."

If you find yourself repeating this loop 5–10 times a day, you're not a developer — you're a prompt operator. The idea for Agent Control came from this exact frustration. 🤖

**So I built it.** An open-source orchestration engine that turns CLI-based AI coding tools (Claude Code, Codex, OpenCode, Gemini, Copilot) into an autonomous software team.

**The workflow it automates:**

1. **Task arrives** — Agent scans GitHub Issues or local buckets for its label (e.g. `ai-backend`)
2. **Opens the CLI** — Provider bridge auto-launches Codex/Claude/OpenCode
3. **Writes the prompt** — Builds it from task context + memory + system instruction + skills + MCP
4. **Waits** — Timeout + signal handling, captures stdout/stderr
5. **Reviews** — Parses results, detects quota/auth errors vs real failures
6. **Runs tests** — If they exist, runs them; if not, glances through the diff
7. **Merges** — Hands off to the next agent or advances the pipeline

**The difference:** You do this loop manually 10 times a day. Agent Control does it 24/7, never gets tired, and asks for human approval at every gate.

**The catch:** Your CLI tools need to be properly set up first — AGENTS.md, skills, MCPs with their access permissions, extra tools like `rtk`, codebase memory, etc. Agent Control doesn't do magic from scratch — it takes your existing setup and puts it on autopilot.

Been building this for about 2 months — now it's open source:

🔗 **GitHub**: https://github.com/serifcolakel/agent-control

Would love to hear your thoughts!

#AgentControl #OpenSource #AIAgents #GoLang #ReactNative #Expo #DevTools #ClaudeCode #Codex #OpenCode #GitHub
