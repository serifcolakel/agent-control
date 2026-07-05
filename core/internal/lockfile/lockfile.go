package lockfile

import (
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"time"
)

// LockFile provides an atomic file-based lock using O_EXCL.
type LockFile struct {
	path string
	fd   *os.File
}

func NewLockFile(path string) *LockFile {
	return &LockFile{path: path}
}

// Acquire creates the lock file atomically. Returns true if acquired.
func (l *LockFile) Acquire() bool {
	if err := os.MkdirAll(filepath.Dir(l.path), 0755); err != nil {
		return false
	}
	fd, err := os.OpenFile(l.path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0644)
	if err != nil {
		return false
	}
	l.fd = fd
	_, err = fmt.Fprint(fd, time.Now().Unix())
	if err != nil {
		l.Release()
		return false
	}
	return true
}

// Release closes and removes the lock file.
func (l *LockFile) Release() {
	if l.fd != nil {
		l.fd.Close()
		l.fd = nil
	}
	if err := os.Remove(l.path); err != nil {
		slog.Warn("lockfile release failed", "path", l.path, "error", err)
	}
}
