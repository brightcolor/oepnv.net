#!/usr/bin/env bash
# Wächter für den Server, läuft über den systemd-Timer fahrtenschreiber-wachter (Einrichtung: installiere-wachter.sh).
# Je Lauf:
#   1. Stand angleichen: `docker compose up -d` erstellt jeden Container neu, dessen Image oder Dateien (compose.yml, .env)
#      vom Stand abweichen. So heilt sich ein Dienst mit altem Image von selbst.
#   2. Neustartschleifen und Beenden durch den Kernel (Speichermangel) erkennen und melden.
#   3. Speicher nahe der Grenze melden, bevor der Kernel beendet.
#   4. Statusseiten von Sammler, Verarbeiter und Auskunft prüfen.
# Meldungen gehen über `fahrtenschreiber melde` an benachrichtigung.ziele; derselbe Befund kommt höchstens alle
# WACHTER_WIEDERHOLUNG Sekunden, Zustände (Speicher, Status, Gesundheit) melden zusätzlich ihr Ende.
# Wartung: Datei WACHTER_AUS_DATEI anlegen, dann tut der Wächter nichts (Dienste bleiben, wie sie sind).
set -uo pipefail
cd "$(dirname "$(readlink -f "$0")")"
# shellcheck disable=SC1091
. ./lib.sh

: "${WACHTER_DIENSTE:=sammler verarbeiter auskunft gleise strassen clickhouse}" # Dienste der compose.yml, die der Wächter prüft
: "${WACHTER_ANGLEICHEN:=ja}"            # ja: Stand angleichen; nein: nur prüfen und melden
: "${WACHTER_SPEICHER_PROZENT:=85}"      # Meldung ab diesem Anteil der Speichergrenze (mem_limit)
: "${WACHTER_NEUSTARTS:=2}"              # Meldung, wenn seit dem letzten Lauf mindestens so viele Neustarts dazukamen
: "${WACHTER_WIEDERHOLUNG:=21600}"       # Sekunden, bevor derselbe Befund erneut gemeldet wird
: "${WACHTER_FEHLER_IN_FOLGE:=2}"        # so viele Läufe in Folge, bevor Status oder Statusseite gemeldet werden
: "${WACHTER_LOGZEILEN:=4}"              # letzte Logzeilen in der Meldung
: "${WACHTER_AUS_DATEI:=/etc/fahrtenschreiber/wachter.aus}"
: "${WACHTER_ZUSTAND:=/var/lib/fahrtenschreiber-wachter}"

if [ -e "$WACHTER_AUS_DATEI" ]; then
  echo "Wartung: $WACHTER_AUS_DATEI liegt vor, der Wächter prüft nichts."
  exit 0
fi
exec 9>"$WACHTER_SPERRE"
flock -n 9 || {
  echo "Ausrollen läuft, dieser Lauf entfällt."
  exit 0
}

mkdir -p "$WACHTER_ZUSTAND/alarme" "$WACHTER_ZUSTAND/zaehler" "$WACHTER_ZUSTAND/neustarts"
jetzt=$(date +%s)
letzte=$(cat "$WACHTER_ZUSTAND/letzte" 2>/dev/null || echo $((jetzt - 600)))
aktiv=" " # Schlüssel der Zustände, die in diesem Lauf noch bestehen

sauber() { printf '%s' "${1//[^A-Za-z0-9._-]/_}"; }

# alarm SCHLUESSEL TITEL TEXT [dringend]: meldet höchstens alle WACHTER_WIEDERHOLUNG Sekunden
alarm() {
  local f="$WACHTER_ZUSTAND/alarme/$(sauber "$1")" alt=0
  [ -f "$f" ] && alt=$(cat "$f")
  printf 'BEFUND %s: %s\n' "$1" "$2"
  if [ $((jetzt - alt)) -ge "$WACHTER_WIEDERHOLUNG" ]; then
    melde "$2" "$3" "${4:-}" && echo "$jetzt" >"$f"
  fi
}

# zustand SCHLUESSEL TITEL TEXT [dringend]: wie alarm; das Ende des Zustands wird am Ende des Laufs gemeldet
zustand() {
  aktiv="$aktiv$(sauber "$1") "
  alarm "$@"
}

# folge SCHLUESSEL schlecht|gut: zählt aufeinanderfolgende schlechte Läufe und liefert die Zahl
folge() {
  local f="$WACHTER_ZUSTAND/zaehler/$(sauber "$1")" n=0
  if [ "$2" = gut ]; then
    rm -f "$f"
    echo 0
    return
  fi
  [ -f "$f" ] && n=$(cat "$f")
  n=$((n + 1))
  echo "$n" >"$f"
  echo "$n"
}

logzeilen() { docker logs --tail "$WACHTER_LOGZEILEN" "$1" 2>&1 | cut -c1-300; }

# 1. Stand angleichen
if [ "$WACHTER_ANGLEICHEN" = ja ]; then
  ausgabe=$(docker compose up -d --no-build 2>&1)
  rc=$?
  if [ $rc -ne 0 ]; then
    alarm "e-angleichen" "fahrtenschreiber: Wächter konnte die Dienste nicht angleichen" \
      "docker compose up -d ist fehlgeschlagen. Meldung:
$(printf '%s\n' "$ausgabe" | tail -6)

Nächster Schritt: auf dem Server im Ordner deploy 'sudo docker compose up -d' ausführen und die Meldung lesen. Häufig fehlt eine Variable in deploy/.env oder die compose.yml hat einen Fehler." dringend
  else
    geaendert=$(printf '%s\n' "$ausgabe" | grep -E 'Recreat|Creat|Start|Stopp' | sed -E 's/^ *Container deploy-(.*)-1 +.*/\1/' | sort -u | tr '\n' ' ')
    if [ -n "${geaendert// /}" ]; then
      alarm "e-angleichen-$(date +%F-%H)" "fahrtenschreiber: Wächter hat Dienste angeglichen" \
        "Die Dienste ${geaendert}liefen nicht mit dem aktuellen Stand von Image oder Dateien (compose.yml, .env) und wurden neu erstellt oder gestartet. Meist liegt ein Ausrollen ohne alle Dienste oder eine geänderte deploy/.env dahinter. Nächster Schritt: nichts, solange die Dienste danach laufen; Meldungen zu Neustarts oder Gesundheit folgen sonst."
    fi
  fi
fi

# Kernel-Log seit dem letzten Lauf, um das Beenden wegen Speichermangels zu finden
kern=$(journalctl -k --since "@$letzte" --no-pager -q 2>/dev/null | grep -i "out of memory\|oom-kill" || true)

# 2. und 3. Container prüfen
ids=""
for d in $WACHTER_DIENSTE; do
  c=$(docker compose ps -a -q "$d" 2>/dev/null | head -1)
  if [ -z "$c" ]; then
    zustand "status-$d" "fahrtenschreiber: Dienst $d fehlt" \
      "Für den Dienst $d gibt es keinen Container. Nächster Schritt: auf dem Server im Ordner deploy 'sudo docker compose up -d $d' ausführen." dringend
    continue
  fi
  read -r status neustarts exitcode oom limit <<<"$(docker inspect -f '{{.State.Status}} {{.RestartCount}} {{.State.ExitCode}} {{.State.OOMKilled}} {{.HostConfig.Memory}}' "$c")"
  ids="$ids $c"

  # Neustarts seit dem letzten Lauf
  nf="$WACHTER_ZUSTAND/neustarts/$d"
  alt=$neustarts
  [ -f "$nf" ] && alt=$(cat "$nf")
  [ "$neustarts" -lt "$alt" ] && alt=$neustarts # Container neu erstellt, der Zähler beginnt von vorn
  echo "$neustarts" >"$nf"
  delta=$((neustarts - alt))
  if [ "$delta" -ge "$WACHTER_NEUSTARTS" ]; then
    alarm "e-neustart-$d" "fahrtenschreiber: $d startet immer wieder neu" \
      "Der Dienst $d wurde seit dem letzten Lauf $delta-mal neu gestartet (Gesamtzahl seit der Erstellung: $neustarts, letzter Exit-Code: $exitcode, Status: $status). Letzte Logzeilen:
$(logzeilen "$c")

Nächster Schritt: auf dem Server 'sudo docker compose logs --tail 50 $d' lesen. Steht dort 'unbekannte Einstellung', läuft ein Dienst mit altem Image: 'sudo bash ausrollen.sh' im Ordner deploy erstellt alle Dienste neu. Beendet der Kernel den Dienst, die Speichergrenze erhöhen (siehe Meldung zum Speicher)." dringend
  fi

  # Beenden durch den Kernel (Speichermangel)
  if printf '%s\n' "$kern" | grep -q "$c" || [ "$oom" = true ]; then
    alarm "e-oom-$d" "fahrtenschreiber: Der Kernel hat $d wegen Speichermangels beendet" \
      "Der Dienst $d überschritt seine Speichergrenze (mem_limit ${limit:-0} Byte) und wurde vom Kernel beendet; Docker startet ihn neu, bis dahin fehlen seine Daten. Nächster Schritt: die Grenze in deploy/.env anheben (FS_<DIENST>_SPEICHER, beim Sammler FS_SPEICHER) und GOMEMLIMIT auf rund 80 Prozent davon setzen, danach 'sudo bash ausrollen.sh'." dringend
  fi

  # Status
  if [ "$status" != running ]; then
    n=$(folge "status-$d" schlecht)
    if [ "$n" -ge "$WACHTER_FEHLER_IN_FOLGE" ]; then
      zustand "status-$d" "fahrtenschreiber: Dienst $d läuft nicht" \
        "Der Dienst $d hat seit $n Läufen in Folge den Status '$status' (Exit-Code $exitcode). Letzte Logzeilen:
$(logzeilen "$c")

Nächster Schritt: auf dem Server 'sudo docker compose logs --tail 50 $d' lesen und 'sudo docker compose up -d $d' ausführen." dringend
    fi
  else
    folge "status-$d" gut >/dev/null
  fi
done

# Speicher: Anteil an der Grenze, nur Container mit Grenze
if [ -n "$ids" ]; then
  while IFS='|' read -r kurz belegt prozent name; do
    [ -z "$kurz" ] && continue
    p=${prozent%%.*}
    p=${p//[^0-9]/}
    [ -z "$p" ] && continue
    if [ "$p" -ge "$WACHTER_SPEICHER_PROZENT" ]; then
      d=$(printf '%s' "$name" | sed -E 's/^deploy-(.*)-1$/\1/')
      zustand "speicher-$d" "fahrtenschreiber: $d belegt $p Prozent seines Speichers" \
        "Der Dienst $d belegt $belegt (${prozent}). Ab 100 Prozent beendet ihn der Kernel. Nächster Schritt: die Grenze in deploy/.env anheben (FS_<DIENST>_SPEICHER, beim Sammler FS_SPEICHER) und GOMEMLIMIT auf rund 80 Prozent davon setzen, danach 'sudo bash ausrollen.sh'. Beim Aufholen nach einem Stillstand ist ein kurzer Anstieg normal."
    fi
  done < <(docker stats --no-stream --format '{{.ID}}|{{.MemUsage}}|{{.MemPerc}}|{{.Name}}' $ids 2>/dev/null)
fi

# 4. Statusseiten
while read -r paar; do
  [ -z "$paar" ] && continue
  name=${paar%%=*}
  url=${paar#*=}
  antwort=$(curl -fsS --max-time 15 "$url" 2>&1)
  if [ $? -eq 0 ] && { printf '%s' "$antwort" | grep -q '"gesund": *true' || printf '%s' "$antwort" | grep -q '"bereit": *true'; }; then
    folge "gesund-$name" gut >/dev/null
  else
    n=$(folge "gesund-$name" schlecht)
    if [ "$n" -ge "$WACHTER_FEHLER_IN_FOLGE" ]; then
      zustand "gesund-$name" "fahrtenschreiber: Statusseite von $name meldet nicht gesund" \
        "Die Statusseite $url antwortet seit $n Läufen in Folge nicht gesund. Antwort: $(printf '%s' "$antwort" | head -c 400)

Nächster Schritt: auf dem Server 'sudo docker compose logs --tail 50 $name' lesen; beim Verarbeiter zusätzlich 'curl -s localhost:8081/health' für die Quelle mit Problemen."
    fi
  fi
done < <(gesundheit_urls)

# Ende von Zuständen melden
for f in "$WACHTER_ZUSTAND"/alarme/*; do
  [ -e "$f" ] || continue
  schluessel=$(basename "$f")
  case "$schluessel" in status-* | speicher-* | gesund-*) ;; *) continue ;; esac
  case "$aktiv" in *" $schluessel "*) continue ;; esac
  melde "fahrtenschreiber: Behoben: $schluessel" "Der Befund '$schluessel' besteht nicht mehr (Prüfung vom $(date '+%d.%m.%Y %H:%M %Z'))." && rm -f "$f"
  echo "BEHOBEN $schluessel"
done

echo "$jetzt" >"$WACHTER_ZUSTAND/letzte"
echo "Wächter fertig: $(date '+%F %T %Z'), Befunde: ${aktiv// /}"
