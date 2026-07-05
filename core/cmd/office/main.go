package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"path/filepath"
)

func main() {
	apiOnly := flag.Bool("api-only", false, "API-only mode")
	host := flag.String("host", "0.0.0.0", "Bind host")
	port := flag.Int("port", 8080, "Bind port")
	flag.Parse()

	projectRoot, _ := os.Getwd()
	templatePath := filepath.Join(projectRoot, "templates", "office.html")

	routes := NewRouter(projectRoot, templatePath)
	mux := routes.SetupRoutes()

	addr := fmt.Sprintf("%s:%d", *host, *port)
	if *apiOnly {
		fmt.Println(json.RawMessage(fmt.Sprintf(`{"port":%d,"host":"%s"}`, *port, *host)))
	}
	slog.Info("Agent Control Office ready", "addr", addr)

	server := &http.Server{
		Addr:    addr,
		Handler: mux,
	}

	if err := server.ListenAndServe(); err != nil {
		slog.Error("server failed", "error", err)
		os.Exit(1)
	}
}
