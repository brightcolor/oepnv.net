## Was ändert sich und warum?

<!-- Ein paar Sätze. Verweis auf das Issue, falls es eins gibt: Closes #123 -->

## Prüfliste

- [ ] `go vet ./...`, `gofmt -l .` und `go test ./...` laufen durch
- [ ] Neue oder geänderte Werte (Schwellen, Zeiträume, Adressen, Listen) sind Einstellungen mit Vorgabe, Prüfung und Eintrag in `deploy/fahrtenschreiber.beispiel.toml`
- [ ] Neue Fehlermeldungen nennen Ursache und nächsten Schritt
- [ ] Tests decken das Verhalten ab, auch mit anderen Werten als der Vorgabe
- [ ] Dokumentation und `CHANGELOG.md` (Abschnitt „Unveröffentlicht“) sind ergänzt; `VERSION` bleibt unverändert, die Version vergibt die CI beim Merge
- [ ] Keine Zugangsdaten, echten Mailadressen oder privaten Server im Beitrag
- [ ] Commits sind signiert (`git commit -s`, Developer Certificate of Origin)
