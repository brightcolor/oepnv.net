package editor

import (
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
)

// Jedes Skript der Seiten muss sich übersetzen lassen; ein Syntaxfehler legt sonst eine ganze Seite still
// (08.10.2026: eine doppelte Textersetzung erzeugte „window.(“, die Karte blieb leer). Läuft nur mit node.
func TestSkripteSyntax(t *testing.T) {
	node, err := exec.LookPath("node")
	if err != nil {
		t.Skip("node nicht installiert")
	}
	inline := regexp.MustCompile(`(?s)<script(\s[^>]*)?>(.*?)</script>`)
	seiten, _ := filepath.Glob("web/*.html")
	skripte, _ := filepath.Glob("web/gestalt/*.js")
	pruefe := func(name, code string) {
		f := filepath.Join(t.TempDir(), "s.js")
		if err := os.WriteFile(f, []byte(code), 0o644); err != nil {
			t.Fatal(err)
		}
		if out, err := exec.Command(node, "--check", f).CombinedOutput(); err != nil {
			t.Errorf("%s: %s", name, strings.TrimSpace(string(out)))
		}
	}
	for _, p := range seiten {
		b, _ := os.ReadFile(p)
		for i, m := range inline.FindAllStringSubmatch(string(b), -1) {
			if strings.TrimSpace(m[2]) != "" && !strings.Contains(m[1], "ld+json") { // strukturierte Daten prüft TestAnwendung
				pruefe(p+" Skript "+string(rune('1'+i)), m[2])
			}
		}
	}
	for _, p := range skripte {
		b, _ := os.ReadFile(p)
		pruefe(p, string(b))
	}
	if len(seiten) == 0 || len(skripte) == 0 {
		t.Fatal("keine Seiten oder Skripte gefunden")
	}
}

// Werte aus dem Fragment der Adresse gelangen nur geprüft und geescaped ins HTML (DOM-XSS über f[].operator,
// 02.11.2026). Der Test in testdata/address_test.js läuft mit node.
func TestAddressFragment(t *testing.T) {
	node, err := exec.LookPath("node")
	if err != nil {
		t.Skip("node nicht installiert")
	}
	out, err := exec.Command(node, filepath.Join("testdata", "address_test.js"), filepath.Join("web", "gestalt")).CombinedOutput()
	if err != nil || strings.TrimSpace(string(out)) != "ok" {
		t.Fatalf("address_test.js: %v\n%s", err, out)
	}
}

// app.js liest das Fragment nur über address.js, und app.html lädt address.js vor app.js.
func TestAddressFragmentWired(t *testing.T) {
	app, _ := os.ReadFile(filepath.Join("web", "gestalt", "app.js"))
	page, _ := os.ReadFile(filepath.Join("web", "app.html"))
	s := string(app)
	start := strings.Index(s, "function leseAdresse()")
	end := strings.Index(s[start:], "\n  }\n")
	if start < 0 || end < 0 {
		t.Fatal("leseAdresse() in app.js nicht gefunden")
	}
	body := s[start : start+end]
	for _, raw := range []string{"z.f;", "z.f :", "= z.f", "z.filter ||", "z.v ||", "z.b ||", "z.t ||", "z.k ||", "a.m = z.m"} {
		if strings.Contains(body, raw) {
			t.Errorf("leseAdresse übernimmt %q ungeprüft; die Prüfung aus address.js (AddressInput) nutzen", raw)
		}
	}
	if !strings.Contains(body, "A.filters(z.f)") {
		t.Error("leseAdresse prüft die Filter nicht mit AddressInput.filters")
	}
	if strings.Contains(s, `data-o="${f.operator}"`) {
		t.Error(`zeichneChips setzt data-o ohne esc()`)
	}
	p := string(page)
	if i, j := strings.Index(p, "/gestalt/address.js"), strings.Index(p, "/gestalt/app.js"); i < 0 || i > j {
		t.Error("app.html lädt address.js nicht vor app.js")
	}
}

// Zwei Funktionen gleichen Namens im selben Skript übersetzen sich, die zweite überdeckt aber still die erste
// (08.10.2026: der Überblick zeigte keine Sätze, weil „zeige“ doppelt stand).
func TestSkripteOhneDoppelteFunktionen(t *testing.T) {
	kopf := regexp.MustCompile(`(?m)^ {0,2}(?:async )?function ([A-Za-zÄÖÜäöüß_]+)\(`)
	skripte, _ := filepath.Glob("web/gestalt/*.js")
	for _, p := range skripte {
		b, _ := os.ReadFile(p)
		gesehen := map[string]bool{}
		for _, m := range kopf.FindAllStringSubmatch(string(b), -1) {
			if gesehen[m[1]] {
				t.Errorf("%s: function %s steht doppelt", p, m[1])
			}
			gesehen[m[1]] = true
		}
	}
}
