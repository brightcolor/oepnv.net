package version

import (
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

// Die Tests prüfen deploy/aktualisieren.sh gegen ein lokales Repository mit Tags. Sie brauchen bash und git und überspringen sich ohne.

// git führt git in einem Ordner aus und bricht bei Fehlern ab.
func git(t *testing.T, dir string, args ...string) {
	t.Helper()
	cmd := exec.Command("git", append([]string{"-c", "user.name=Test", "-c", "user.email=test@example.org", "-c", "commit.gpgsign=false", "-c", "tag.gpgsign=false"}, args...)...)
	cmd.Dir = dir
	if aus, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("git %v: %v\n%s", args, err, aus)
	}
}

// schreibe legt eine Datei samt Ordnern an.
func schreibe(t *testing.T, dir, name, inhalt string) {
	t.Helper()
	pfad := filepath.Join(dir, filepath.FromSlash(name))
	if err := os.MkdirAll(filepath.Dir(pfad), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(pfad, []byte(inhalt), 0o644); err != nil {
		t.Fatal(err)
	}
}

// quelle legt ein Repository an, das GitHub nachstellt: je Version ein Commit mit Tag. ausrollen.sh dort schreibt eine Markierung.
func quelle(t *testing.T, versionen ...string) string {
	t.Helper()
	if _, err := exec.LookPath("git"); err != nil {
		t.Skip("git fehlt, deploy/aktualisieren.sh wird nicht geprüft")
	}
	dir := t.TempDir()
	git(t, dir, "init", "-q", "-b", "main")
	for _, v := range versionen {
		schreibe(t, dir, "VERSION", v+"\n")
		schreibe(t, dir, "deploy/ausrollen.sh", "#!/usr/bin/env bash\necho \"ausgerollt $(cat ../VERSION)\" >> ../marke.txt\n")
		git(t, dir, "add", "-A")
		git(t, dir, "commit", "-q", "-m", "Version "+v)
		git(t, dir, "tag", "v"+v)
	}
	return dir
}

// server legt einen Ordner an, wie er vor dem ersten Lauf liegt: deploy mit Skript und lib.sh, dazu Dateien des Betreibers.
func server(t *testing.T) string {
	t.Helper()
	dir := t.TempDir()
	for _, name := range []string{"aktualisieren.sh", "lib.sh"} {
		roh, err := os.ReadFile(filepath.Join(wurzel(t), "deploy", name))
		if err != nil {
			t.Fatal(err)
		}
		schreibe(t, dir, "deploy/"+name, string(roh))
	}
	schreibe(t, dir, "VERSION", "0.0.1\n")
	schreibe(t, dir, "deploy/.env", "GEHEIM=1\n")
	schreibe(t, dir, "deploy/fahrtenschreiber.toml", "# Betreiber\n")
	return dir
}

// aktualisiere ruft das Skript auf dem Server-Ordner auf. Der Abstand zur Umgebung: Einstellungsdatei des Wächters liegt nicht vor.
func aktualisiere(t *testing.T, srv, quelleDir string, env []string, args ...string) (string, error) {
	t.Helper()
	cmd := exec.Command(bash(t), append([]string{"aktualisieren.sh"}, args...)...)
	cmd.Dir = filepath.Join(srv, "deploy")
	cmd.Env = append(os.Environ(),
		"AKTUALISIEREN_QUELLE="+filepath.ToSlash(quelleDir),
		"AKTUALISIEREN_BILD=oepnv-test-bild-gibt-es-nicht:lokal",
		"FS_WACHTER_EINSTELLUNGEN="+filepath.ToSlash(filepath.Join(srv, "gibt-es-nicht")),
		"GIT_CONFIG_GLOBAL="+os.DevNull,
	)
	cmd.Env = append(cmd.Env, env...)
	aus, err := cmd.CombinedOutput()
	return string(aus), err
}

func marke(t *testing.T, srv string) string {
	t.Helper()
	roh, err := os.ReadFile(filepath.Join(srv, "marke.txt"))
	if err != nil {
		return ""
	}
	return string(roh)
}

func TestAktualisierenNimmtHoechstesTag(t *testing.T) {
	q := quelle(t, "0.9.0", "0.10.0", "0.2.5")
	srv := server(t)
	aus, err := aktualisiere(t, srv, q, nil)
	if err != nil {
		t.Fatalf("aktualisieren: %v\n%s", err, aus)
	}
	if got := strings.TrimSpace(lies(t, srv, "VERSION")); got != "0.10.0" {
		t.Errorf("VERSION: erwartet 0.10.0 (höchstes Tag nach Versionsnummer), bekam %q", got)
	}
	if got := marke(t, srv); got != "ausgerollt 0.10.0\n" {
		t.Errorf("ausrollen.sh lief nicht wie erwartet: %q", got)
	}
	for _, name := range []string{"deploy/.env", "deploy/fahrtenschreiber.toml"} {
		if _, err := os.Stat(filepath.Join(srv, filepath.FromSlash(name))); err != nil {
			t.Errorf("%s des Betreibers ging verloren: %v", name, err)
		}
	}
	if !strings.Contains(aus, "Stand vorher: 0.0.1") || !strings.Contains(aus, "Stand jetzt: 0.10.0 (v0.10.0)") {
		t.Errorf("Ausgabe nennt Vorher und Jetzt nicht: %s", aus)
	}
}

func TestAktualisierenMitTagAuchAeltererStand(t *testing.T) {
	q := quelle(t, "0.1.0", "0.2.0", "0.3.0")
	srv := server(t)
	if aus, err := aktualisiere(t, srv, q, nil); err != nil {
		t.Fatalf("erster Lauf: %v\n%s", err, aus)
	}
	if aus, err := aktualisiere(t, srv, q, nil, "v0.2.0"); err != nil {
		t.Fatalf("Lauf mit Tag: %v\n%s", err, aus)
	}
	if got := strings.TrimSpace(lies(t, srv, "VERSION")); got != "0.2.0" {
		t.Errorf("VERSION: erwartet 0.2.0, bekam %q", got)
	}
	if got := marke(t, srv); got != "ausgerollt 0.3.0\nausgerollt 0.2.0\n" {
		t.Errorf("Reihenfolge der Ausrollläufe: %q", got)
	}
}

func TestAktualisierenOhneAusrollen(t *testing.T) {
	q := quelle(t, "0.1.0")
	srv := server(t)
	if aus, err := aktualisiere(t, srv, q, []string{"AKTUALISIEREN_AUSROLLEN=nein"}); err != nil {
		t.Fatalf("aktualisieren: %v\n%s", err, aus)
	}
	if got := strings.TrimSpace(lies(t, srv, "VERSION")); got != "0.1.0" {
		t.Errorf("VERSION: %q", got)
	}
	if got := marke(t, srv); got != "" {
		t.Errorf("ausrollen.sh lief trotz AKTUALISIEREN_AUSROLLEN=nein: %q", got)
	}
}

func TestAktualisierenFehlermeldungen(t *testing.T) {
	q := quelle(t, "0.1.0")
	faelle := []struct {
		name    string
		env     []string
		args    []string
		meldung string
	}{
		{"unbekanntes Tag", nil, []string{"v9.9.9"}, "Das Tag v9.9.9 gibt es"},
		{"falsche Form", nil, []string{"neueste"}, "vMAJOR.MINOR.PATCH"},
		{"falsches Ausrollen", []string{"AKTUALISIEREN_AUSROLLEN=vielleicht"}, nil, "Erlaubt sind ja und nein"},
		{"falsche Anzahl", []string{"AKTUALISIEREN_BILDER_BEHALTEN=0"}, nil, "ganze Zahl ab 1"},
		{"Quelle nicht erreichbar", []string{"AKTUALISIEREN_QUELLE=" + filepath.ToSlash(filepath.Join(q, "gibt-es-nicht"))}, nil, "AKTUALISIEREN_QUELLE"},
	}
	for _, f := range faelle {
		srv := server(t)
		aus, err := aktualisiere(t, srv, q, f.env, f.args...)
		if err == nil || !strings.Contains(aus, f.meldung) {
			t.Errorf("%s: erwartet Fehler mit %q, bekam %q (Fehler: %v)", f.name, f.meldung, aus, err)
		}
		if got := marke(t, srv); got != "" {
			t.Errorf("%s: ausrollen.sh lief trotz Fehler: %q", f.name, got)
		}
		if got := strings.TrimSpace(lies(t, srv, "VERSION")); got != "0.0.1" {
			t.Errorf("%s: VERSION wurde trotz Fehler geändert: %q", f.name, got)
		}
	}
}

// Beim ersten Lauf nach einem tar-Ausrollen gibt es noch keine Datei VERSION: Das Skript meldet "unbekannt" ohne Fehlerzeile.
func TestAktualisierenErsterLaufOhneVersionsdatei(t *testing.T) {
	q := quelle(t, "0.1.0")
	srv := server(t)
	if err := os.Remove(filepath.Join(srv, "VERSION")); err != nil {
		t.Fatal(err)
	}
	aus, err := aktualisiere(t, srv, q, nil)
	if err != nil {
		t.Fatalf("aktualisieren: %v\n%s", err, aus)
	}
	if strings.Contains(aus, "No such file") {
		t.Errorf("Ausgabe enthält eine Fehlerzeile zur fehlenden Datei VERSION: %s", aus)
	}
	if !strings.Contains(aus, "Stand vorher: unbekannt") || !strings.Contains(aus, "Stand jetzt: 0.1.0 (v0.1.0)") {
		t.Errorf("Ausgabe nennt Vorher und Jetzt nicht: %s", aus)
	}
}
