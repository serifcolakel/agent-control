package notifications

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"os"
	"strings"
)

// SendTelegramMessage sends a message via the Telegram Bot API.
// Uses TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID from env vars (or
// caller-provided values).
func SendTelegramMessage(text string, botToken, chatID string) {
	token, chatID := resolveSecrets(botToken, chatID)
	if token == "" || chatID == "" {
		slog.Warn("Telegram notification skipped: TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID not set.")
		return
	}

	payload := map[string]any{
		"chat_id":    chatID,
		"text":       text,
		"parse_mode": "Markdown",
	}

	body, _ := json.Marshal(payload)

	// First attempt with Markdown
	resp, err := http.Post(
		fmt.Sprintf("https://api.telegram.org/bot%s/sendMessage", token),
		"application/json",
		bytes.NewReader(body),
	)
	if err != nil {
		slog.Error("failed to send Telegram message", "error", err)
		return
	}
	defer resp.Body.Close()

	if resp.StatusCode == 400 {
		// Retry without Markdown
		resp.Body.Close()
		delete(payload, "parse_mode")
		body, _ = json.Marshal(payload)
		resp, err = http.Post(
			fmt.Sprintf("https://api.telegram.org/bot%s/sendMessage", token),
			"application/json",
			bytes.NewReader(body),
		)
		if err != nil {
			slog.Error("failed to send Telegram message (retry)", "error", err)
			return
		}
		defer resp.Body.Close()
	}

	if resp.StatusCode != 200 {
		respBody, _ := io.ReadAll(io.LimitReader(resp.Body, 1024))
		slog.Error("Telegram API error", "status", resp.StatusCode, "body", string(respBody))
	} else {
		slog.Info("Telegram notification sent.")
	}
}

func resolveSecrets(botToken, chatID string) (string, string) {
	if botToken == "" {
		botToken = os.Getenv("TELEGRAM_BOT_TOKEN")
	}
	if chatID == "" {
		chatID = os.Getenv("TELEGRAM_CHAT_ID")
	}
	// Fallback: try loading from DB
	if botToken == "" || chatID == "" {
		// Simple file-based fallback
		if data, err := os.ReadFile("engine/data/agentctrl.db"); err == nil {
			_ = data // DB read is handled by caller
		}
	}
	return strings.TrimSpace(botToken), strings.TrimSpace(chatID)
}
