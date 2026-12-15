package main

import (
	"bytes"
	"context"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"
)

const (
	maxBodyBytes         = 1 << 20 // 1 MB total request cap
	maxFileCount         = 20
	maxFileBytes         = 200 * 1024 // 200 KB per file
	defaultTimeoutS      = 12
	defaultMaxConcurrent = 4
)

type SourceFile struct {
	Name string `json:"name"`
	Body string `json:"body"`
}

type VerifyRequest struct {
	ModulePath string       `json:"modulePath"`
	Files      []SourceFile `json:"files"`
}

type VerifyResponse struct {
	Passed      bool   `json:"passed"`
	ExitCode    int    `json:"exitCode"`
	TestsPassed int    `json:"testsPassed"`
	TestsFailed int    `json:"testsFailed"`
	DurationMs  int64  `json:"durationMs"`
	Stdout      string `json:"stdout"`
	Stderr      string `json:"stderr"`
	Error       string `json:"error,omitempty"`
}

type PreviewRequest struct {
	ModulePath string       `json:"modulePath"`
	RenderPath string       `json:"renderPath"`
	Files      []SourceFile `json:"files"`
}

type PreviewResponse struct {
	Success    bool   `json:"success"`
	Markdown   string `json:"markdown"`
	DurationMs int64  `json:"durationMs"`
	Stdout     string `json:"stdout,omitempty"`
	Stderr     string `json:"stderr,omitempty"`
	Error      string `json:"error,omitempty"`
}

type HealthResponse struct {
	Status       string `json:"status"`
	GnoAvailable bool   `json:"gnoAvailable"`
	GnoVersion   string `json:"gnoVersion"`
	GnoRoot      string `json:"gnoRoot"`
}

var (
	pkgDeclPattern = regexp.MustCompile(`(?m)^\s*package\s+([a-zA-Z_][a-zA-Z0-9_]*)`)
	jobSemaphore   chan struct{}
	sharedSecret   string
)

func main() {
	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}

	sharedSecret = strings.TrimSpace(os.Getenv("RUNNER_SHARED_SECRET"))
	maxConc := defaultMaxConcurrent
	if rawConc := strings.TrimSpace(os.Getenv("RUNNER_MAX_CONCURRENT")); rawConc != "" {
		if parsed, err := strconv.Atoi(rawConc); err == nil && parsed > 0 && parsed <= 16 {
			maxConc = parsed
		}
	}
	jobSemaphore = make(chan struct{}, maxConc)

	mux := http.NewServeMux()
	mux.HandleFunc("/health", withCORS(handleHealth))
	mux.HandleFunc("/verify", withCORS(withRunnerAuth(withConcurrencyLimit(handleVerify))))
	mux.HandleFunc("/preview", withCORS(withRunnerAuth(withConcurrencyLimit(handlePreview))))

	server := &http.Server{
		Addr:              ":" + port,
		Handler:           mux,
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       20 * time.Second,
		WriteTimeout:      30 * time.Second,
	}

	log.Printf("RealmWorkbench Gno verify runner listening on :%s", port)
	if err := server.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		log.Fatalf("runner failed: %v", err)
	}
}

func withCORS(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type, X-Runner-Secret")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next(w, r)
	}
}

func withRunnerAuth(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if sharedSecret != "" {
			provided := r.Header.Get("X-Runner-Secret")
			if subtle.ConstantTimeCompare([]byte(provided), []byte(sharedSecret)) != 1 {
				writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "unauthorized runner access"})
				return
			}
		}
		next(w, r)
	}
}

func withConcurrencyLimit(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		timer := time.NewTimer(2 * time.Second)
		defer timer.Stop()
		select {
		case jobSemaphore <- struct{}{}:
			defer func() { <-jobSemaphore }()
			next(w, r)
		case <-timer.C:
			writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "runner busy, please retry shortly"})
		case <-r.Context().Done():
			writeJSON(w, http.StatusRequestTimeout, map[string]string{"error": "request canceled"})
		}
	}
}

func handleHealth(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "method not allowed"})
		return
	}

	gnoPath, err := exec.LookPath("gno")
	available := err == nil && gnoPath != ""
	version := ""
	if available {
		ctx, cancel := context.WithTimeout(r.Context(), 3*time.Second)
		defer cancel()
		out, vErr := exec.CommandContext(ctx, gnoPath, "version").CombinedOutput()
		if vErr == nil {
			version = strings.TrimSpace(string(out))
		}
	}

	writeJSON(w, http.StatusOK, HealthResponse{
		Status:       "ok",
		GnoAvailable: available,
		GnoVersion:   version,
		GnoRoot:      os.Getenv("GNOROOT"),
	})
}

func handleVerify(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "method not allowed"})
		return
	}

	var req VerifyRequest
	if err := decodeLimitedJSON(w, r, &req); err != nil {
		writeJSON(w, http.StatusBadRequest, VerifyResponse{Error: err.Error()})
		return
	}

	tmpDir, err := prepareWorkspace(req.ModulePath, req.Files)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, VerifyResponse{Error: err.Error()})
		return
	}
	defer os.RemoveAll(tmpDir)

	res := runGnoTest(r.Context(), tmpDir, []string{"test", "-v", "."})
	writeJSON(w, http.StatusOK, res)
}

func handlePreview(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "method not allowed"})
		return
	}

	var req PreviewRequest
	if err := decodeLimitedJSON(w, r, &req); err != nil {
		writeJSON(w, http.StatusBadRequest, PreviewResponse{Error: err.Error()})
		return
	}

	pkgName, hasRender := detectPackageAndRender(req.Files)
	if pkgName == "" {
		writeJSON(w, http.StatusBadRequest, PreviewResponse{Error: "no valid package declaration found in .gno files"})
		return
	}
	if !hasRender {
		writeJSON(w, http.StatusOK, PreviewResponse{
			Success:  false,
			Error:    "No Render(path string) string function found in this package.",
			Markdown: "",
		})
		return
	}

	tmpDir, err := prepareWorkspace(req.ModulePath, req.Files)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, PreviewResponse{Error: err.Error()})
		return
	}
	defer os.RemoveAll(tmpDir)

	const startMarker = "__RW_PREVIEW_START__"
	const endMarker = "__RW_PREVIEW_END__"

	syntheticTest := "package " + pkgName + "\n\n" +
		"import (\n" +
		"\t\"testing\"\n" +
		")\n\n" +
		"func TestRealmWorkbenchPreview(t *testing.T) {\n" +
		"\tout := Render(" + strconv.Quote(req.RenderPath) + ")\n" +
		"\tprintln(" + strconv.Quote(startMarker) + ")\n" +
		"\tprintln(out)\n" +
		"\tprintln(" + strconv.Quote(endMarker) + ")\n" +
		"}\n"

	previewFile := filepath.Join(tmpDir, "_rw_preview_test.gno")
	if err := os.WriteFile(previewFile, []byte(syntheticTest), 0o600); err != nil {
		writeJSON(w, http.StatusInternalServerError, PreviewResponse{Error: "failed to write synthetic preview test"})
		return
	}

	res := runGnoTest(r.Context(), tmpDir, []string{"test", "-v", "-run", "TestRealmWorkbenchPreview", "."})
	combined := res.Stdout + "\n" + res.Stderr
	markdown, ok := extractBetweenMarkers(combined, startMarker, endMarker)
	if !res.Passed || !ok {
		writeJSON(w, http.StatusOK, PreviewResponse{
			Success:    false,
			DurationMs: res.DurationMs,
			Stdout:     res.Stdout,
			Stderr:     res.Stderr,
			Error:      "Render preview execution failed",
		})
		return
	}

	writeJSON(w, http.StatusOK, PreviewResponse{
		Success:    true,
		Markdown:   markdown,
		DurationMs: res.DurationMs,
	})
}

func decodeLimitedJSON(w http.ResponseWriter, r *http.Request, dst any) error {
	r.Body = http.MaxBytesReader(w, r.Body, maxBodyBytes)
	dec := json.NewDecoder(r.Body)
	if err := dec.Decode(dst); err != nil {
		return errors.New("invalid JSON payload or body exceeds 1MB limit")
	}
	return nil
}

func prepareWorkspace(modulePath string, files []SourceFile) (string, error) {
	if len(files) == 0 {
		return "", errors.New("at least one source file is required")
	}
	if len(files) > maxFileCount {
		return "", errors.New("too many files (max 20)")
	}

	tmpDir, err := os.MkdirTemp("", "rw-gno-*")
	if err != nil {
		return "", errors.New("failed to create temporary workspace")
	}

	hasGnomod := false
	for _, f := range files {
		cleanName, err := sanitizeFilename(f.Name)
		if err != nil {
			_ = os.RemoveAll(tmpDir)
			return "", err
		}
		if len(f.Body) > maxFileBytes {
			_ = os.RemoveAll(tmpDir)
			return "", errors.New("file exceeds 200KB limit: " + cleanName)
		}
		if cleanName == "gnomod.toml" {
			hasGnomod = true
		}
		target := filepath.Join(tmpDir, cleanName)
		if err := os.WriteFile(target, []byte(f.Body), 0o600); err != nil {
			_ = os.RemoveAll(tmpDir)
			return "", errors.New("failed to write file: " + cleanName)
		}
	}

	if !hasGnomod {
		mod := strings.TrimSpace(modulePath)
		if mod == "" {
			mod = "gno.land/r/demo/workbench_app"
		}
		gnomod := "module = " + strconv.Quote(mod) + "\ngno = \"0.9\"\n"
		if err := os.WriteFile(filepath.Join(tmpDir, "gnomod.toml"), []byte(gnomod), 0o600); err != nil {
			_ = os.RemoveAll(tmpDir)
			return "", errors.New("failed to write default gnomod.toml")
		}
	}

	return tmpDir, nil
}

func sanitizeFilename(name string) (string, error) {
	trimmed := strings.TrimSpace(name)
	if trimmed == "" || strings.Contains(trimmed, "..") || strings.Contains(trimmed, "/") || strings.Contains(trimmed, "\\") {
		return "", errors.New("invalid filename (flat package directory files only): " + name)
	}
	if trimmed != "gnomod.toml" && !strings.HasSuffix(trimmed, ".gno") {
		return "", errors.New("only .gno and gnomod.toml files are permitted: " + name)
	}
	return trimmed, nil
}

func detectPackageAndRender(files []SourceFile) (string, bool) {
	pkgName := ""
	hasRender := false
	for _, f := range files {
		if !strings.HasSuffix(f.Name, ".gno") || strings.HasSuffix(f.Name, "_test.gno") {
			continue
		}
		if pkgName == "" {
			if m := pkgDeclPattern.FindStringSubmatch(f.Body); len(m) > 1 {
				pkgName = m[1]
			}
		}
		if strings.Contains(f.Body, "func Render(") {
			hasRender = true
		}
	}
	return pkgName, hasRender
}

func runGnoTest(parentCtx context.Context, dir string, args []string) VerifyResponse {
	timeoutS := defaultTimeoutS
	if raw := os.Getenv("RUNNER_TIMEOUT_SECONDS"); raw != "" {
		if parsed, err := strconv.Atoi(raw); err == nil && parsed > 0 && parsed <= 30 {
			timeoutS = parsed
		}
	}

	ctx, cancel := context.WithTimeout(parentCtx, time.Duration(timeoutS)*time.Second)
	defer cancel()

	start := time.Now()
	cmd := exec.CommandContext(ctx, "gno", args...)
	cmd.Dir = dir
	cmd.Env = []string{
		"PATH=" + os.Getenv("PATH"),
		"HOME=" + dir,
		"GNOROOT=" + os.Getenv("GNOROOT"),
	}

	var stdoutBuf, stderrBuf bytes.Buffer
	cmd.Stdout = &stdoutBuf
	cmd.Stderr = &stderrBuf

	err := cmd.Run()
	elapsed := time.Since(start).Milliseconds()

	stdout := stdoutBuf.String()
	stderr := stderrBuf.String()
	passedCount, failedCount := countTestResults(stdout + "\n" + stderr)

	exitCode := 0
	errMsg := ""
	if err != nil {
		exitCode = 1
		var exitErr *exec.ExitError
		if errors.As(err, &exitErr) {
			exitCode = exitErr.ExitCode()
		}
		if errors.Is(ctx.Err(), context.DeadlineExceeded) {
			errMsg = "gno test timed out"
		} else {
			errMsg = err.Error()
		}
	}

	return VerifyResponse{
		Passed:      err == nil,
		ExitCode:    exitCode,
		TestsPassed: passedCount,
		TestsFailed: failedCount,
		DurationMs:  elapsed,
		Stdout:      stdout,
		Stderr:      stderr,
		Error:       errMsg,
	}
}

func countTestResults(output string) (int, int) {
	passed := 0
	failed := 0
	for _, line := range strings.Split(output, "\n") {
		trimmed := strings.TrimSpace(line)
		if strings.HasPrefix(trimmed, "--- PASS:") {
			passed++
		} else if strings.HasPrefix(trimmed, "--- FAIL:") {
			failed++
		}
	}
	return passed, failed
}

func extractBetweenMarkers(text, startMarker, endMarker string) (string, bool) {
	startIdx := strings.Index(text, startMarker)
	if startIdx < 0 {
		return "", false
	}
	rest := text[startIdx+len(startMarker):]
	rest = strings.TrimPrefix(rest, "\r\n")
	rest = strings.TrimPrefix(rest, "\n")

	endIdx := strings.Index(rest, endMarker)
	if endIdx < 0 {
		return "", false
	}
	out := strings.TrimSuffix(rest[:endIdx], "\n")
	out = strings.TrimSuffix(out, "\r")
	return out, true
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}
