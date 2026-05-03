"""Generic Prompt Manager for v2 architecture.
Moves logic from hardcoded classes to config-driven templates.
"""
from __future__ import annotations

import json
import os
from .models import MemoryContext, Task

class PromptManager:
    @staticmethod
    def build_prompt(task: Task, memory: MemoryContext, agent_config: dict) -> str:
        role = agent_config.get("role", "Agent")
        instruction = os.getenv("AGENT_PROMPT_OVERRIDE") or agent_config.get("instruction", "Görevini en iyi şekilde yap.")
        skills = agent_config.get("skills", [])
        
        # Skill hints from semantic IDs
        skills_hint = "\n".join(f"- {s}" for s in skills) if skills else "Gerekli yetenekler dinamik olarak atanacak."
        
        # Format recent history
        history_json = json.dumps(memory.recent_events[:5], ensure_ascii=False, indent=2)
        handoffs_json = json.dumps(memory.recent_handoffs, ensure_ascii=False, indent=2)

        return (
            f"Sen Agent'in {role} rolündeki yapay zeka asistanısın.\n\n"
            f"## TALİMATLARIN\n"
            f"{instruction}\n\n"
            f"## KULLANMAN GEREKEN YETENEKLER (SKILLS)\n"
            f"{skills_hint}\n\n"
            f"## MEVCUT GÖREV\n"
            f"**ID**: {task.identifier}\n"
            f"**Başlık**: {task.title}\n"
            f"**URL**: {task.url}\n"
            f"**Durum**: {task.state_name}\n"
            f"**Öncelik**: {task.priority}\n\n"
            f"### Açıklama\n"
            f"{task.description or '(Açıklama belirtilmemiş)'}\n\n"
            f"## GEÇMİŞ VE BAĞLAM (EVENT STREAM)\n"
            f"```json\n{history_json}\n```\n\n"
            f"### Önceki Agent'tan Gelen Bilgiler\n"
            f"```json\n{handoffs_json}\n```\n\n"
            f"## ÖNEMLİ KURALLAR\n"
            f"1. Çıktı formatına kesinlikle uy.\n"
            f"2. Teknik kararlarını Agent Control mimarisine uygun ver.\n"
            f"3. SADECE şu anahtarları içeren bir JSON döndür:\n"
            f"- `status`: 'success', 'blocked' veya 'failed'\n"
            f"- `summary`: Yapılan işin kısa özeti (Türkçe)\n"
            f"- `blockers`: Varsa engelleyici durumlar listesi\n"
            f"- `next_action`: Bir sonraki agent veya adım için talimat\n"
        )

def get_strategy(agent_type: str):
    # Backward compatibility for orchestrator
    return PromptManager()
