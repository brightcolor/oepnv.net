package version

import (
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

// Die Tests prüfen bin/next-version und bin/set-version, die die CI beim Merge ausführt (.github/workflows/release.yml).
// Sie brauchen bash und überspringen sich ohne.

// wurzel liefert den Ordner des Repositorys (zwei Ebenen über diesem Paket).
func wurzel(t *testing.T) string {
	t.Helper()
	dir, err := filepath.Abs(filepath.Join("..", ".."))
	if err != nil {
		t.Fatalf("Repository-Ordner: %v", err)
	}
	return dir
}

// bash liefert den Pfad zu bash oder überspringt den Test.
func bash(t *testing.T) string {
	t.Helper()
	pfad, err := exec.LookPath("bash")
	if err != nil {
		t.Skip("bash fehlt, die Skripte in bin/ werden nicht geprüft")
	}
	return pfad
}

// laufe führt ein Skript aus bin/ aus und liefert Ausgabe und Fehler.
func laufe(t *testing.T, skript string, args ...string) (string, error) {
	t.Helper()
	cmd := exec.Command(bash(t), append([]string{filepath.ToSlash(filepath.Join(wurzel(t), "bin", skript))}, args...)...)
	aus, err := cmd.CombinedOutput()
	return strings.TrimSpace(string(aus)), err
}

// TestVersionDateiPasstZurKonstante stellt sicher, dass VERSION und die Konstante nie auseinanderlaufen.
func TestVersionDateiPasstZurKonstante(t *testing.T) {
	roh, err := os.ReadFile(filepath.Join(wurzel(t), "VERSION"))
	if err != nil {
		t.Fatalf("VERSION lesen: %v", err)
	}
	if got := strings.TrimSpace(string(roh)); got != Version {
		t.Fatalf("VERSION enthält %q, die Konstante in internal/version/version.go %q. Beide gemeinsam ändern, am besten mit bin/set-version.", got, Version)
	}
}

func TestNextVersion(t *testing.T) {
	faelle := []struct {
		version, labels, erwartet string
	}{
		{"0.1.0", "", "0.1.1"},
		{"0.1.0", "patch", "0.1.1"},
		{"0.1.0", "minor", "0.2.0"},
		{"0.1.0", "major", "1.0.0"},
		{"0.9.9", "", "0.9.10"},
		{"1.2.3", "minor", "1.3.0"},
		{"1.2.3", "major", "2.0.0"},
		{"1.2.3", "bug,minor", "1.3.0"},
		{"1.2.3", "patch,minor", "1.3.0"},
		{"1.2.3", "minor,major", "2.0.0"},
		{"1.2.3", "major,minor", "2.0.0"},
		{"1.2.3", " Minor ", "1.3.0"},
		{"1.2.3", "dokumentation", "1.2.4"},
		{"10.20.30", "minor", "10.21.0"},
	}
	for _, f := range faelle {
		got, err := laufe(t, "next-version", f.version, f.labels)
		if err != nil || got != f.erwartet {
			t.Errorf("next-version %q %q: erwartet %q, bekam %q (Fehler: %v)", f.version, f.labels, f.erwartet, got, err)
		}
	}
}

func TestNextVersionFalscheVersion(t *testing.T) {
	for _, v := range []string{"", "1.2", "v1.2.3", "1.2.3-rc1", "a.b.c"} {
		got, err := laufe(t, "next-version", v, "minor")
		if err == nil {
			t.Errorf("next-version %q: erwartet einen Fehler, bekam %q", v, got)
			continue
		}
		if !strings.Contains(got, "MAJOR.MINOR.PATCH") || !strings.Contains(got, "VERSION") {
			t.Errorf("next-version %q: die Meldung nennt weder das Format noch die Datei: %q", v, got)
		}
	}
}

// baum legt ein kleines Repository mit allen Dateien an, die bin/set-version anfasst.
func baum(t *testing.T) string {
	t.Helper()
	dir := t.TempDir()
	dateien := map[string]string{
		"VERSION":                     "0.1.0\n",
		"internal/version/version.go": "package version\n\nvar Version = \"0.1.0\"\n",
		"README.md":                   "Aktuelle Version: @@VERSION@@\n",
		"docs/betrieb.md":             "Seit Version @@VERSION@@ gibt es die Einstellung.\n",
		"CHANGELOG.md":                "# Changelog\n\n## Unveröffentlicht\n\n- Neues Ding, seit @@VERSION@@.\n\n## 0.1.0 (07.10.2026)\n\nErste Version.\n",
	}
	for name, inhalt := range dateien {
		pfad := filepath.Join(dir, filepath.FromSlash(name))
		if err := os.MkdirAll(filepath.Dir(pfad), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(pfad, []byte(inhalt), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	return dir
}

func lies(t *testing.T, dir, name string) string {
	t.Helper()
	roh, err := os.ReadFile(filepath.Join(dir, filepath.FromSlash(name)))
	if err != nil {
		t.Fatal(err)
	}
	return string(roh)
}

func TestSetVersion(t *testing.T) {
	for _, nummer := range []string{"0.2.0", "3.14.15"} {
		dir := baum(t)
		if got, err := laufe(t, "set-version", nummer, "08.12.2026", filepath.ToSlash(dir)); err != nil {
			t.Fatalf("set-version %s: %v (%s)", nummer, err, got)
		}
		if got := lies(t, dir, "VERSION"); got != nummer+"\n" {
			t.Errorf("VERSION: %q", got)
		}
		if got := lies(t, dir, "internal/version/version.go"); !strings.Contains(got, `var Version = "`+nummer+`"`) {
			t.Errorf("version.go: %q", got)
		}
		if got := lies(t, dir, "README.md"); got != "Aktuelle Version: "+nummer+"\n" {
			t.Errorf("README.md: %q", got)
		}
		if got := lies(t, dir, "docs/betrieb.md"); !strings.Contains(got, "Seit Version "+nummer+" gibt") {
			t.Errorf("docs/betrieb.md: %q", got)
		}
		erwartet := "## Unveröffentlicht\n\n## " + nummer + " (08.12.2026)\n\n- Neues Ding, seit " + nummer + ".\n\n## 0.1.0 (07.10.2026)"
		if got := lies(t, dir, "CHANGELOG.md"); !strings.Contains(got, erwartet) {
			t.Errorf("CHANGELOG.md enthält nicht\n%s\nsondern\n%s", erwartet, got)
		}
	}
}

func TestSetVersionOhnePlatzhalterUndOhneChangelog(t *testing.T) {
	dir := baum(t)
	for _, name := range []string{"README.md", "CHANGELOG.md", "docs/betrieb.md"} {
		if err := os.Remove(filepath.Join(dir, filepath.FromSlash(name))); err != nil {
			t.Fatal(err)
		}
	}
	if got, err := laufe(t, "set-version", "0.1.1", "08.12.2026", filepath.ToSlash(dir)); err != nil {
		t.Fatalf("set-version ohne optionale Dateien: %v (%s)", err, got)
	}
	if got := lies(t, dir, "VERSION"); got != "0.1.1\n" {
		t.Errorf("VERSION: %q", got)
	}
}

func TestSetVersionFalscheEingaben(t *testing.T) {
	dir := filepath.ToSlash(baum(t))
	faelle := []struct {
		args    []string
		meldung string
	}{
		{[]string{"1.2", "08.12.2026", dir}, "MAJOR.MINOR.PATCH"},
		{[]string{"", "08.12.2026", dir}, "MAJOR.MINOR.PATCH"},
		{[]string{"0.2.0", "2026-12-08", dir}, "TT.MM.JJJJ"},
	}
	for _, f := range faelle {
		got, err := laufe(t, "set-version", f.args...)
		if err == nil || !strings.Contains(got, f.meldung) {
			t.Errorf("set-version %q: erwartet Fehler mit %q, bekam %q (Fehler: %v)", f.args, f.meldung, got, err)
		}
	}
	if got := lies(t, filepath.FromSlash(dir), "VERSION"); got != "0.1.0\n" {
		t.Errorf("VERSION wurde trotz Fehler geändert: %q", got)
	}
}
