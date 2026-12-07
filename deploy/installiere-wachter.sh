#!/usr/bin/env bash
# Richtet den Wächter als systemd-Timer ein oder aktualisiert ihn; wiederholbar. Aufruf im Ordner deploy:
#   sudo bash installiere-wachter.sh
# ausrollen.sh ruft das Skript am Ende selbst auf, der Wächter bleibt so auf dem Stand des Repos.
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"
ordner=$PWD
# shellcheck disable=SC1091
. ./lib.sh
: "${WACHTER_INTERVALL:=5min}" # Abstand zwischen zwei Läufen (systemd-Zeitangabe)

[ -e wachter.beispiel ] && [ ! -e /etc/default/fahrtenschreiber-wachter ] && install -m 0644 wachter.beispiel /etc/default/fahrtenschreiber-wachter

geaendert=0
einheit() { # QUELLE ZIEL
  local neu
  neu=$(mktemp)
  sed -e "s#@ORDNER@#$ordner#g" -e "s#@INTERVALL@#$WACHTER_INTERVALL#g" "$1" >"$neu"
  if ! cmp -s "$neu" "$2"; then
    install -m 0644 "$neu" "$2"
    geaendert=1
  fi
  rm -f "$neu"
}
einheit systemd/fahrtenschreiber-wachter.service /etc/systemd/system/fahrtenschreiber-wachter.service
einheit systemd/fahrtenschreiber-wachter.timer /etc/systemd/system/fahrtenschreiber-wachter.timer
mkdir -p /etc/fahrtenschreiber /var/lib/fahrtenschreiber-wachter
[ "$geaendert" = 1 ] && systemctl daemon-reload
systemctl enable --now fahrtenschreiber-wachter.timer >/dev/null
echo "Wächter eingerichtet: alle $WACHTER_INTERVALL (systemctl list-timers fahrtenschreiber-wachter)"
