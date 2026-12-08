# Pausa por uso del plan, recursos de la máquina y apagado del servidor de desarrollo.
# Lo cargan scripts/noche.sh y scripts/dia.sh con source, después de scripts/candado-lib.sh.
# Ver docs/noche.md, «Pausa por uso».
#
# Variables (las de prueba solo las cambian las pruebas de tests/noche-uso.test.ts):
#   UMBRAL_USO          0.90   utilization a partir de la cual se pausa.
#   VIGILAR_CADA        20     segundos entre dos lecturas del .jsonl mientras claude corre.
#   MARGEN_RENOVACION   180    segundos que se esperan después de resetsAt.
#   MAX_ESPERA_USO      21600  si la renovación está más lejos que esto (6 horas), no se espera: sale con 5.
#   DISCO_MINIMO_MB     3072   menos libre en el disco del repositorio: sale con 6.
#   MEMORIA_MINIMA_MB   1024   menos MemAvailable: sale con 7.
#   PUERTO_DEV          3001   puerto del next dev o dev:doble que se apaga al terminar cada sesión.
#   DORMIR              (vacío) de prueba: si tiene valor, toda espera por uso dura esos segundos.
#   DISCO_LIBRE_MB, MEMORIA_LIBRE_MB  de prueba: simulan lo libre en vez de medirlo.

UMBRAL_USO="${UMBRAL_USO:-0.90}"
VIGILAR_CADA="${VIGILAR_CADA:-20}"
MARGEN_RENOVACION="${MARGEN_RENOVACION:-180}"
MAX_ESPERA_USO="${MAX_ESPERA_USO:-21600}"
DISCO_MINIMO_MB="${DISCO_MINIMO_MB:-3072}"
MEMORIA_MINIMA_MB="${MEMORIA_MINIMA_MB:-1024}"
PUERTO_DEV="${PUERTO_DEV:-3001}"
USO_MJS="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/uso.mjs"

# Lo que dejó la última sesión vigilada: «porcentaje<TAB>tipo<TAB>resetsAt<TAB>motivo», o vacío.
USO_PAUSA=""
SESION_PID=""

uso_hora() { TZ=America/Bogota date -d "@$1" '+%Y-%m-%d %H:%M'; }

# sesion_vigilada <jsonl> <err> <argumentos de claude...>
# Corre claude en segundo plano y lee su .jsonl cada VIGILAR_CADA segundos. Si el uso pasa el umbral,
# le manda TERM y espera a que salga (KILL a los 60 segundos). Deja el código en SESION_SALIDA y, si
# hay que pausar (por el umbral, por un «rejected» o por un resultado de límite alcanzado), USO_PAUSA.
sesion_vigilada() {
  local jsonl="$1" err="$2" t=0 n
  shift 2
  USO_PAUSA=""
  # 9>&- : el hijo no hereda el candado; lo tiene el script y nadie más.
  "$CLAUDE_BIN" "$@" < /dev/null > "$jsonl" 2> "$err" 9>&- &
  SESION_PID=$!
  while kill -0 "$SESION_PID" 2> /dev/null; do
    sleep 1 9>&-
    t=$((t + 1))
    [ "$t" -ge "$VIGILAR_CADA" ] || continue
    t=0
    if USO_PAUSA="$(node "$USO_MJS" sesion "$UMBRAL_USO" "$jsonl" 9>&-)"; then
      echo "[$(date +%H:%M:%S)] Uso al $(cut -f1 <<< "$USO_PAUSA") %: termino la sesión con TERM." >&2
      kill -TERM "$SESION_PID" 2> /dev/null
      for ((n = 0; n < 60; n++)); do
        kill -0 "$SESION_PID" 2> /dev/null || break
        sleep 1 9>&-
      done
      kill -KILL "$SESION_PID" 2> /dev/null
      break
    fi
    USO_PAUSA=""
  done
  wait "$SESION_PID" 2> /dev/null
  SESION_SALIDA=$?
  SESION_PID=""
  # Al terminar sola: ¿terminó por el límite?
  if [ -z "$USO_PAUSA" ]; then
    USO_PAUSA="$(node "$USO_MJS" sesion "$UMBRAL_USO" "$jsonl" 9>&-)" || USO_PAUSA=""
  fi
  return 0
}

# sesion_matar: va en el trap de salida. Si el script muere con una sesión viva, la termina.
sesion_matar() {
  [ -n "${SESION_PID:-}" ] || return 0
  kill -TERM "$SESION_PID" 2> /dev/null
}

# estado_anotar <línea>: agrega la línea al principio de la sección «Pausas por uso» de docs/estado.md.
# Si la sección no existe, la crea al final.
estado_anotar() {
  local linea="$1" archivo="docs/estado.md"
  mkdir -p docs
  [ -f "$archivo" ] || printf '# Estado\n' > "$archivo"
  if ! grep -q '^## Pausas por uso$' "$archivo"; then
    printf '\n## Pausas por uso\n\nLas escribe el script, sin el modelo, cuando se acaba el uso del plan o la máquina no alcanza. La más reciente va primero.\n\n' >> "$archivo"
  fi
  # La línea va justo después del párrafo «Las escribe el script…» y su línea en blanco. Si lo que sigue no
  # es otra pausa («- …»), deja una línea en blanco para no pegarse al texto siguiente.
  LINEA="$linea" awk '
    pendiente {
      pendiente = 0
      if ($0 !~ /^- /) print ""
    }
    { print }
    /^## Pausas por uso$/ { enSeccion = 1; next }
    enSeccion && /^Las escribe el script/ { vistaNota = 1; next }
    enSeccion && vistaNota && !puesta && /^$/ { print ENVIRON["LINEA"]; puesta = 1; pendiente = 1 }
    END { if (!puesta) print ENVIRON["LINEA"] }
  ' "$archivo" > "$archivo.tmp" && mv -f "$archivo.tmp" "$archivo"
}

# guardar_y_subir <asunto>: git add -A, commit y push de v1. Si algo falla, lo dice y sigue.
guardar_y_subir() {
  git add -A 9>&- &&
    git commit -q -m "$1" 9>&- ||
    echo "No pude hacer el commit «$1»." >&2
  git push -q origin v1 9>&- || echo "No pude hacer push de v1." >&2
}

# pausa_guardar <etiqueta>: con USO_PAUSA puesto, anota en docs/estado.md dónde iba la sesión y lo sube
# con asunto «<etiqueta> en curso: pausa por uso al NN %». Nunca «cerrado».
pausa_guardar() {
  local etiqueta="$1" pct tipo resets motivo archivos renueva
  IFS=$'\t' read -r pct tipo resets motivo <<< "$USO_PAUSA"
  archivos="$(git status --short 9>&- | head -n 15 | sed 's/^ *//' | paste -sd ',' - | sed 's/,/, /g')"
  [ -n "$archivos" ] || archivos="sin cambios"
  if [ "${resets:-0}" -gt 0 ]; then renueva="$(uso_hora "$resets")"; else renueva="sin dato"; fi
  local por="umbral de $UMBRAL_USO"
  [ "$motivo" = "limite" ] && por="límite alcanzado"
  estado_anotar "- $etiqueta · $(uso_hora "$(date +%s)") (Bogotá) · uso al $pct % ($por) · $tipo · se renueva $renueva (Bogotá) · archivos: $archivos"
  guardar_y_subir "$etiqueta en curso: pausa por uso al $pct %"
}

# esperar_renovacion: espera hasta resetsAt más MARGEN_RENOVACION. Devuelve 1 sin esperar si la renovación
# está a más de MAX_ESPERA_USO. Sin resetsAt espera ESPERA_REINTENTO (900 segundos si no está puesta).
esperar_renovacion() {
  local pct tipo resets motivo falta
  IFS=$'\t' read -r pct tipo resets motivo <<< "$USO_PAUSA"
  if [ "${resets:-0}" -gt 0 ]; then
    falta=$((resets - $(date +%s)))
    if [ "$falta" -gt "$MAX_ESPERA_USO" ]; then
      echo "La renovación de $tipo es el $(uso_hora "$resets") (Bogotá), a más de $((MAX_ESPERA_USO / 3600)) horas. No espero." >&2
      return 1
    fi
    falta=$((falta + MARGEN_RENOVACION))
    [ "$falta" -gt 0 ] || falta=0
  else
    falta="${ESPERA_REINTENTO:-900}"
  fi
  [ -n "${DORMIR:-}" ] && falta="$DORMIR"
  echo "[$(date +%H:%M:%S)] Pausa por uso ($tipo al $pct %): espero $falta segundos." >&2
  sleep "$falta" 9>&-
}

# uso_previo <archivos...>: si el último evento de las últimas 6 horas pasa el umbral y no se ha renovado,
# deja USO_PAUSA puesto y devuelve 0.
uso_previo() {
  USO_PAUSA="$(node "$USO_MJS" reciente "$UMBRAL_USO" "$((MAX_ESPERA_USO / 3600))" "$@" 9>&-)" && return 0
  USO_PAUSA=""
  return 1
}

disco_libre_mb() {
  if [ -n "${DISCO_LIBRE_MB:-}" ]; then echo "$DISCO_LIBRE_MB"; return; fi
  df -Pk . | awk 'NR == 2 { print int($4 / 1024) }'
}

memoria_libre_mb() {
  if [ -n "${MEMORIA_LIBRE_MB:-}" ]; then echo "$MEMORIA_LIBRE_MB"; return; fi
  awk '/^MemAvailable:/ { print int($2 / 1024) }' /proc/meminfo 2> /dev/null || echo 999999
}

# recursos_revisar <etiqueta>: sale con 6 si queda poco disco y con 7 si queda poca memoria, después de
# anotarlo en docs/estado.md (y subirlo, si se puede).
recursos_revisar() {
  local etiqueta="$1" libre
  libre="$(disco_libre_mb)"
  if [ "$libre" -lt "$DISCO_MINIMO_MB" ]; then
    echo "Quedan $libre MB libres en el disco (mínimo $DISCO_MINIMO_MB). Me detengo con 6." >&2
    estado_anotar "- $etiqueta · $(uso_hora "$(date +%s)") (Bogotá) · no arrancó: quedan $libre MB libres en el disco, el mínimo es $DISCO_MINIMO_MB"
    guardar_y_subir "$etiqueta en curso: pausa por poco disco"
    exit 6
  fi
  libre="$(memoria_libre_mb)"
  if [ "$libre" -lt "$MEMORIA_MINIMA_MB" ]; then
    echo "Quedan $libre MB de memoria disponible (mínimo $MEMORIA_MINIMA_MB). Me detengo con 7." >&2
    estado_anotar "- $etiqueta · $(uso_hora "$(date +%s)") (Bogotá) · no arrancó: quedan $libre MB de memoria disponible, el mínimo es $MEMORIA_MINIMA_MB"
    guardar_y_subir "$etiqueta en curso: pausa por poca memoria"
    exit 7
  fi
}

# puerto_apagar: termina los procesos de este usuario que escuchan en PUERTO_DEV y son next dev o
# dev:doble, junto con sus padres que también lo sean (pnpm dev:doble → dev-doble.mjs → next dev →
# next-server). No toca procesos de otros usuarios ni lo que no sea next.
puerto_apagar() {
  local pids pid padre cmd lista="" n
  pids="$(ss -ltnpH "sport = :$PUERTO_DEV" 2> /dev/null | grep -o 'pid=[0-9]*' | cut -d= -f2 | sort -u)"
  for pid in $pids; do
    while [ -n "$pid" ] && [ "$pid" -gt 1 ] && [ -O "/proc/$pid" ]; do
      cmd="$(tr '\0' ' ' < "/proc/$pid/cmdline" 2> /dev/null)"
      case "$cmd" in
        *next* | *dev-doble* | *dev:doble*) lista="$lista $pid" ;;
        *) break ;;
      esac
      padre="$(awk '{ print $4 }' "/proc/$pid/stat" 2> /dev/null)"
      pid="$padre"
    done
  done
  [ -n "$lista" ] || return 0
  echo "Apago lo que quedó escuchando en el puerto $PUERTO_DEV:$lista" >&2
  # shellcheck disable=SC2086
  kill -TERM $lista 2> /dev/null
  for ((n = 0; n < 20; n++)); do
    ss -ltnH "sport = :$PUERTO_DEV" 2> /dev/null | grep -q . || return 0
    sleep 0.5 9>&-
  done
  # shellcheck disable=SC2086
  kill -KILL $lista 2> /dev/null
  return 0
}
