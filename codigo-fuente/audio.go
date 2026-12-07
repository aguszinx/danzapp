package main

// Devoluciones de voz. La tablet manda la grabación en fragmentos (unos 5 s cada uno) mientras
// graba. Cada grabación ("toma") tiene un identificador: los fragmentos de la toma actual se
// agregan al archivo en orden; una toma nueva para la misma rutina y juez reemplaza a la anterior.
// Mandar dos veces el mismo fragmento no lo duplica (la tablet reintenta hasta recibir la
// confirmación). Los archivos quedan en <carpeta del programa>/audios/<rutina>/<juez>.<ext>.

import (
	"archive/zip"
	"bytes"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"sort"
	"strconv"
	"strings"
	"time"
)

const (
	maxFragmentoAudio = 4 << 20  // 4 MB por fragmento
	maxArchivoAudio   = 60 << 20 // 60 MB por grabación
)

var idSeguro = regexp.MustCompile(`^[A-Za-z0-9_-]{1,64}$`)

type estadoAudio struct {
	RoutineID string  `json:"routine_id"`
	JudgeID   string  `json:"judge_id"`
	Take      string  `json:"take"`
	Chunks    int     `json:"chunks"`
	Bytes     int64   `json:"bytes"`
	Seconds   float64 `json:"seconds"`
	Mime      string  `json:"mime"`
	Complete  bool    `json:"complete"`
	UpdatedAt string  `json:"updated_at"`
}

func extensionAudio(mime string) string {
	switch {
	case strings.Contains(mime, "mp4"), strings.Contains(mime, "aac"):
		return ".m4a"
	case strings.Contains(mime, "ogg"):
		return ".ogg"
	default:
		return ".webm"
	}
}

func (s *Store) rutaAudio(rutina, juez, mime string) string {
	return filepath.Join(s.dir, "audios", rutina, juez+extensionAudio(mime))
}

func (s *Store) leerEstadoAudio(rutina, juez string) (estadoAudio, error) {
	e := estadoAudio{RoutineID: rutina, JudgeID: juez}
	var completo int
	err := s.db.QueryRow(`SELECT take,chunks,bytes,seconds,mime,complete,updated_at FROM audio WHERE routine_id=? AND judge_id=?`, rutina, juez).
		Scan(&e.Take, &e.Chunks, &e.Bytes, &e.Seconds, &e.Mime, &completo, &e.UpdatedAt)
	e.Complete = completo == 1
	return e, err
}

// errFueraDeOrden indica qué fragmento espera el servidor.
type errFueraDeOrden struct{ esperado int }

func (e errFueraDeOrden) Error() string {
	return fmt.Sprintf("se esperaba el fragmento %d", e.esperado)
}

// guardarFragmento agrega un fragmento de audio. Devuelve cuántos fragmentos tiene la toma.
func (s *Store) guardarFragmento(rutina, juez, toma string, seq int, final bool, segundos float64, mime string, datos []byte) (estadoAudio, error) {
	if !idSeguro.MatchString(rutina) || !idSeguro.MatchString(juez) || !idSeguro.MatchString(toma) {
		return estadoAudio{}, errors.New("identificador inválido")
	}
	actual, err := s.leerEstadoAudio(rutina, juez)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return actual, err
	}
	nueva := errors.Is(err, sql.ErrNoRows) || actual.Take != toma
	if nueva {
		if seq != 0 {
			// Toma que el servidor no conoce (o ya reemplazada por otra): hay que empezar de cero.
			return actual, errFueraDeOrden{0}
		}
		if !errors.Is(err, sql.ErrNoRows) {
			os.Remove(s.rutaAudio(rutina, juez, actual.Mime)) // la grabación nueva reemplaza a la anterior
		}
		actual = estadoAudio{RoutineID: rutina, JudgeID: juez, Take: toma, Mime: mime}
	}
	if seq < actual.Chunks {
		return actual, nil // ya lo teníamos: la tablet reintentó
	}
	if seq > actual.Chunks {
		return actual, errFueraDeOrden{actual.Chunks}
	}
	if actual.Bytes+int64(len(datos)) > maxArchivoAudio {
		return actual, errors.New("la grabación es demasiado larga")
	}
	ruta := s.rutaAudio(rutina, juez, actual.Mime)
	if err := os.MkdirAll(filepath.Dir(ruta), 0o755); err != nil {
		return actual, err
	}
	modo := os.O_CREATE | os.O_WRONLY | os.O_APPEND
	if seq == 0 {
		modo = os.O_CREATE | os.O_WRONLY | os.O_TRUNC
	}
	archivo, err := os.OpenFile(ruta, modo, 0o644)
	if err != nil {
		return actual, err
	}
	if _, err := archivo.Write(datos); err != nil {
		archivo.Close()
		return actual, err
	}
	if err := archivo.Sync(); err != nil { // confirmar recién cuando está en disco
		archivo.Close()
		return actual, err
	}
	if err := archivo.Close(); err != nil {
		return actual, err
	}
	actual.Chunks++
	actual.Bytes += int64(len(datos))
	if segundos > actual.Seconds {
		actual.Seconds = segundos
	}
	actual.Complete = final
	actual.UpdatedAt = time.Now().UTC().Format(time.RFC3339)
	completo := 0
	if final {
		completo = 1
	}
	_, err = s.db.Exec(`INSERT INTO audio(routine_id,judge_id,take,chunks,bytes,seconds,mime,complete,updated_at) VALUES(?,?,?,?,?,?,?,?,?)
		ON CONFLICT(routine_id,judge_id) DO UPDATE SET take=excluded.take,chunks=excluded.chunks,bytes=excluded.bytes,seconds=excluded.seconds,mime=excluded.mime,complete=excluded.complete,updated_at=excluded.updated_at`,
		rutina, juez, actual.Take, actual.Chunks, actual.Bytes, actual.Seconds, actual.Mime, completo, actual.UpdatedAt)
	return actual, err
}

func (s *Store) borrarAudio(rutina, juez string) error {
	actual, err := s.leerEstadoAudio(rutina, juez)
	if errors.Is(err, sql.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	os.Remove(s.rutaAudio(rutina, juez, actual.Mime))
	_, err = s.db.Exec(`DELETE FROM audio WHERE routine_id=? AND judge_id=?`, rutina, juez)
	return err
}

func (s *Store) listarAudios() ([]estadoAudio, error) {
	filas, err := s.db.Query(`SELECT routine_id,judge_id,take,chunks,bytes,seconds,mime,complete,updated_at FROM audio ORDER BY routine_id,judge_id`)
	if err != nil {
		return nil, err
	}
	defer filas.Close()
	lista := []estadoAudio{}
	for filas.Next() {
		var e estadoAudio
		var completo int
		if err := filas.Scan(&e.RoutineID, &e.JudgeID, &e.Take, &e.Chunks, &e.Bytes, &e.Seconds, &e.Mime, &completo, &e.UpdatedAt); err != nil {
			return nil, err
		}
		e.Complete = completo == 1
		lista = append(lista, e)
	}
	return lista, filas.Err()
}

// recibirFragmento atiende la subida de un fragmento (de la tablet o de la mesa).
func recibirFragmento(s *Store, w http.ResponseWriter, r *http.Request, juez string) {
	q := r.URL.Query()
	if r.Method == http.MethodDelete {
		if err := s.borrarAudio(q.Get("routine"), juez); err != nil {
			http.Error(w, "no se pudo borrar el audio", 500)
			return
		}
		w.WriteHeader(204)
		return
	}
	if r.Method != http.MethodPost {
		http.Error(w, "método no permitido", 405)
		return
	}
	seq, err := strconv.Atoi(q.Get("seq"))
	if err != nil || seq < 0 {
		http.Error(w, "fragmento inválido", 400)
		return
	}
	segundos, _ := strconv.ParseFloat(q.Get("seconds"), 64)
	mime := q.Get("mime")
	if mime == "" {
		mime = "audio/webm"
	}
	datos, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxFragmentoAudio))
	if err != nil {
		http.Error(w, "fragmento demasiado grande", 413)
		return
	}
	estado, err := s.guardarFragmento(q.Get("routine"), juez, q.Get("take"), seq, q.Get("final") == "1", segundos, mime, datos)
	w.Header().Set("Content-Type", "application/json")
	var fuera errFueraDeOrden
	switch {
	case errors.As(err, &fuera):
		w.WriteHeader(409)
		json.NewEncoder(w).Encode(map[string]any{"expected": fuera.esperado})
	case err != nil:
		http.Error(w, err.Error(), 400)
	default:
		json.NewEncoder(w).Encode(map[string]any{"received": estado.Chunks, "complete": estado.Complete})
	}
}

// rutinaDelEvento confirma que la rutina existe en el evento guardado.
func rutinaDelEvento(s *Store, rutina string) bool {
	var raw string
	if s.db.QueryRow("SELECT data FROM event_state WHERE id=1").Scan(&raw) != nil {
		return false
	}
	var datos struct {
		Routines []struct {
			ID string `json:"id"`
		} `json:"routines"`
	}
	json.Unmarshal([]byte(raw), &datos)
	for _, r := range datos.Routines {
		if r.ID == rutina {
			return true
		}
	}
	return false
}

// audioJuez: POST/DELETE /api/judge-audio/<código>?routine=&take=&seq=&final=&seconds=&mime=
func audioJuez(s *Store, w http.ResponseWriter, r *http.Request) {
	codigo := strings.TrimPrefix(r.URL.Path, "/api/judge-audio/")
	var raw string
	if s.db.QueryRow("SELECT data FROM event_state WHERE id=1").Scan(&raw) != nil {
		http.Error(w, "evento no encontrado", 404)
		return
	}
	var datos map[string]json.RawMessage
	json.Unmarshal([]byte(raw), &datos)
	juez, ok := findJudge(datos, codigo)
	if !ok {
		http.Error(w, "juez no encontrado", 404)
		return
	}
	if !rutinaDelEvento(s, r.URL.Query().Get("routine")) {
		http.Error(w, "rutina no encontrada", 400)
		return
	}
	recibirFragmento(s, w, r, juez)
}

// nombreArchivo deja solo caracteres válidos en nombres de archivo de Windows y Linux.
func nombreArchivo(texto string) string {
	texto = strings.Map(func(r rune) rune {
		if strings.ContainsRune(`\/:*?"<>|`, r) || r < 32 {
			return '-'
		}
		return r
	}, strings.TrimSpace(texto))
	if texto == "" {
		return "sin nombre"
	}
	if len([]rune(texto)) > 60 {
		texto = string([]rune(texto)[:60])
	}
	return texto
}

// buscarConversor devuelve la ruta de FFmpeg (junto a DanzApp o en PATH), o "" si no está.
var buscarConversor = func() string {
	nombre := "ffmpeg"
	if runtime.GOOS == "windows" {
		nombre += ".exe"
	}
	if exe, err := os.Executable(); err == nil {
		junto := filepath.Join(filepath.Dir(exe), nombre)
		if _, err := os.Stat(junto); err == nil {
			return junto
		}
	}
	if ruta, err := exec.LookPath(nombre); err == nil {
		return ruta
	}
	return ""
}

// convertirAudioMP3 conserva el original y convierte la grabación para exportarla.
func convertirAudioMP3(conversor, origen string, destino io.Writer) error {
	cmd := exec.Command(conversor, "-nostdin", "-hide_banner", "-loglevel", "error", "-i", origen, "-vn", "-codec:a", "libmp3lame", "-b:a", "96k", "-f", "mp3", "pipe:1")
	cmd.Stdout = destino
	var detalle strings.Builder
	cmd.Stderr = &detalle
	if err := cmd.Run(); err != nil {
		return fmt.Errorf("no se pudo convertir el audio: %w: %s", err, detalle.String())
	}
	return nil
}

// zipAudios arma el ZIP: audios/<Academia>/<N.º>_<Competidor - Coreografía>/Juez_<Nombre>.<ext>
func zipAudios(s *Store, w io.Writer) error {
	var raw string
	if err := s.db.QueryRow("SELECT data FROM event_state WHERE id=1").Scan(&raw); err != nil {
		return err
	}
	var datos struct {
		Routines []struct {
			ID         string `json:"id"`
			Order      int    `json:"order"`
			Competitor string `json:"competitor"`
			Choreo     string `json:"choreo"`
			Academy    string `json:"academy"`
		} `json:"routines"`
		Judges []struct {
			ID   string `json:"id"`
			Name string `json:"name"`
		} `json:"judges"`
	}
	if err := json.Unmarshal([]byte(raw), &datos); err != nil {
		return err
	}
	audios, err := s.listarAudios()
	if err != nil {
		return err
	}
	sort.Slice(audios, func(i, j int) bool {
		return audios[i].RoutineID+audios[i].JudgeID < audios[j].RoutineID+audios[j].JudgeID
	})
	z := zip.NewWriter(w)
	conversor := buscarConversor()
	originales, fallidos := 0, []string{}
	for _, a := range audios {
		carpeta, juez := "Rutina "+a.RoutineID, "Juez "+a.JudgeID
		academia := "Sin academia"
		for _, r := range datos.Routines {
			if r.ID == a.RoutineID {
				titulo := r.Competitor
				if r.Choreo != "" {
					titulo += " - " + r.Choreo
				}
				carpeta = fmt.Sprintf("%03d_%s", r.Order, nombreArchivo(titulo))
				if strings.TrimSpace(r.Academy) != "" {
					academia = r.Academy
				}
			}
		}
		for _, j := range datos.Judges {
			if j.ID == a.JudgeID {
				juez = "Juez_" + j.Name
			}
		}
		if !a.Complete {
			juez += " (incompleto)"
		}
		base := fmt.Sprintf("audios/%s/%s/%s", nombreArchivo(academia), carpeta, nombreArchivo(juez))
		origen := s.rutaAudio(a.RoutineID, a.JudgeID, a.Mime)
		// Con FFmpeg se entrega MP3; si no está o la conversión falla, va el original.
		contenido, extension := []byte(nil), ".mp3"
		if conversor != "" {
			var mp3 bytes.Buffer
			if err := convertirAudioMP3(conversor, origen, &mp3); err == nil {
				contenido = mp3.Bytes()
			} else {
				fallidos = append(fallidos, base)
				s.registrar("ERROR", "exportación de audios", base+": "+err.Error())
			}
		}
		if contenido == nil {
			original, err := os.ReadFile(origen)
			if err != nil {
				continue // el archivo ya no está en disco
			}
			contenido, extension = original, extensionAudio(a.Mime)
			originales++
		}
		destino, err := z.CreateHeader(&zip.FileHeader{Name: base + extension, Method: zip.Store, Modified: time.Now()})
		if err != nil {
			return err
		}
		if _, err := destino.Write(contenido); err != nil {
			return err
		}
	}
	if originales > 0 {
		aviso := "Algunos audios van en su formato original (WebM/M4A), sin convertir a MP3.\n"
		if conversor == "" {
			aviso = "Los audios van en su formato original (WebM/M4A) porque FFmpeg no está junto a DanzApp.\n" +
				"Se escuchan con VLC o con el navegador. Para recibirlos en MP3, poné ffmpeg (o ffmpeg.exe en Windows)\n" +
				"en la carpeta de DanzApp y volvé a descargar.\n"
		}
		for _, f := range fallidos {
			aviso += "No se pudo convertir: " + f + "\n"
		}
		if nota, err := z.Create("LEEME - formato de audios.txt"); err == nil {
			nota.Write([]byte(aviso))
		}
	}
	return z.Close()
}

// rutasAudioMesa registra las rutas de audio que usa la mesa (solo desde esta computadora).
func rutasAudioMesa(s *Store, mux *http.ServeMux) {
	mux.HandleFunc("/api/audio", func(w http.ResponseWriter, r *http.Request) {
		lista, err := s.listarAudios()
		if err != nil {
			http.Error(w, "error de lectura", 500)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		json.NewEncoder(w).Encode(lista)
	})
	mux.HandleFunc("/api/audio/upload", func(w http.ResponseWriter, r *http.Request) {
		juez := r.URL.Query().Get("judge")
		if !rutinaDelEvento(s, r.URL.Query().Get("routine")) {
			http.Error(w, "rutina no encontrada", 400)
			return
		}
		recibirFragmento(s, w, r, juez)
	})
	mux.HandleFunc("/api/audio/file", func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query()
		estado, err := s.leerEstadoAudio(q.Get("routine"), q.Get("judge"))
		if err != nil {
			http.NotFound(w, r)
			return
		}
		archivo, err := os.Open(s.rutaAudio(estado.RoutineID, estado.JudgeID, estado.Mime))
		if err != nil {
			http.NotFound(w, r)
			return
		}
		defer archivo.Close()
		w.Header().Set("Content-Type", strings.Split(estado.Mime, ";")[0])
		w.Header().Set("Cache-Control", "no-store")
		http.ServeContent(w, r, "", time.Time{}, archivo)
	})
	mux.HandleFunc("/api/export/audios.zip", func(w http.ResponseWriter, r *http.Request) {
		temporal, err := os.CreateTemp("", "danzapp-audios-*.zip")
		if err != nil {
			http.Error(w, "No se pudo preparar el ZIP", http.StatusInternalServerError)
			return
		}
		defer os.Remove(temporal.Name())
		defer temporal.Close()
		if err := zipAudios(s, temporal); err != nil {
			s.registrar("ERROR", ipCliente(r), "Exportación de audios: "+err.Error())
			http.Error(w, "No se pudo armar el ZIP de audios.", http.StatusInternalServerError)
			return
		}
		if _, err := temporal.Seek(0, io.SeekStart); err != nil {
			http.Error(w, "No se pudo leer el ZIP", http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "application/zip")
		w.Header().Set("Content-Disposition", `attachment; filename="DanzApp audios.zip"`)
		http.ServeContent(w, r, "DanzApp audios.zip", time.Time{}, temporal)
	})
}
