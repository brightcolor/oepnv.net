# Gemeinsame Funktionen für ausrollen.sh und wachter.sh. Wird mit `. ./lib.sh` im Ordner deploy eingelesen.

# Einstellungen des Betreibers: /etc/default/fahrtenschreiber-wachter (Vorlage: wachter.beispiel)
EINSTELLUNGEN_DATEI="${FS_WACHTER_EINSTELLUNGEN:-/etc/default/fahrtenschreiber-wachter}"
if [ -r "$EINSTELLUNGEN_DATEI" ]; then
  # shellcheck disable=SC1090
  . "$EINSTELLUNGEN_DATEI"
fi

# Sperre zwischen Ausrollen und Wächter: wer sie hält, ändert gerade die Container
: "${WACHTER_SPERRE:=/run/lock/fahrtenschreiber-ausrollen.lock}"
# Container, die das Image fahrtenschreiber:lokal nutzen
: "${FS_IMAGE_DIENSTE:=sammler verarbeiter auskunft gleise strassen}"

# env_wert NAME VORGABE: Wert aus deploy/.env, sonst die Vorgabe der compose.yml
env_wert() {
  local w
  w=$(grep -m1 "^$1=" .env 2>/dev/null | cut -d= -f2-) || true
  printf '%s' "${w:-$2}"
}

# gesundheit_urls: "dienst=url"-Paare der Statusseiten, aus .env mit den Vorgaben der compose.yml
gesundheit_urls() {
  if [ -n "${WACHTER_GESUNDHEIT:-}" ]; then
    printf '%s\n' $WACHTER_GESUNDHEIT
    return
  fi
  printf 'sammler=http://%s/health\n' "$(env_wert FS_STATUS 127.0.0.1:8080)"
  printf 'verarbeiter=http://%s/health\n' "$(env_wert FS_VERARBEITER_STATUS 127.0.0.1:8081)"
  printf 'auskunft=http://%s/health\n' "$(env_wert FS_AUSKUNFT_STATUS 127.0.0.1:8082)"
}

# melde TITEL TEXT [dringend]: schickt die Meldung an benachrichtigung.ziele (Mail, ntfy) über den Befehl melde.
# Mit WACHTER_TROCKEN=1 steht sie nur im Log.
melde() {
  if [ "${WACHTER_TROCKEN:-0}" = 1 ]; then
    printf 'MELDUNG (Trockenlauf): %s\n%s\n' "$1" "$2"
    return 0
  fi
  docker compose run --rm -T --no-deps auskunft melde -konfig /konfig/fahrtenschreiber.toml \
    -titel "$1" -text "$2" ${3:+-dringend} >/dev/null 2>&1 || {
    printf 'Die Meldung "%s" ließ sich nicht verschicken (benachrichtigung.ziele, smtp_server prüfen: docker compose run --rm -T --no-deps auskunft meldetest -konfig /konfig/fahrtenschreiber.toml).\n' "$1" >&2
    return 1
  }
}
