package main

import (
	"context"
	"database/sql"
	"embed"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"io/fs"
	"log"
	"math"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"time"

	"github.com/mattn/go-isatty"
)

//go:embed web/*
var webFiles embed.FS

//go:embed paginas/*
var paginas embed.FS

// Configuración de HTTPS (ver tls.go). ca es nil si no se pudo preparar: DanzApp sigue por HTTP.
var (
	ca          *autoridad
	puertoHTTPS = "3443"
)

// rutasPublicas pueden abrirse desde cualquier dispositivo de la red: asistente de instalación del
// certificado, prueba de micrófono y descarga del certificado de la CA (que no es secreto).
func esRutaPublica(ruta string) bool {
	return ruta == "/instalar" || ruta == "/prueba" || ruta == "/certificado/danzapp-ca.crt" ||
		ruta == "/acceso" || ruta == "/api/admin-login"
}

func paginaConDatos(w http.ResponseWriter, nombre string) {
	contenido, err := paginas.ReadFile("paginas/" + nombre)
	if err != nil {
		http.NotFound(w, nil)
		return
	}
	huella := "no disponible"
	if ca != nil {
		huella = huellaCA(ca.der)
	}
	texto := strings.NewReplacer("{{PUERTO_HTTPS}}", puertoHTTPS, "{{HUELLA}}", huella).Replace(string(contenido))
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	io.WriteString(w, texto)
}

func handler(s *Store) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("/api/lan", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		datos := map[string]string{"host": lanHost(r.Host)}
		if ca != nil && datos["host"] != "" {
			ip, _, _ := net.SplitHostPort(datos["host"])
			datos["httpsHost"] = net.JoinHostPort(ip, puertoHTTPS)
			datos["huella"] = huellaCA(ca.der)
		}
		json.NewEncoder(w).Encode(datos)
	})
	mux.HandleFunc("/instalar", func(w http.ResponseWriter, r *http.Request) { paginaConDatos(w, "instalar.html") })
	mux.HandleFunc("/prueba", func(w http.ResponseWriter, r *http.Request) { paginaConDatos(w, "prueba.html") })
	mux.HandleFunc("/certificado/danzapp-ca.crt", func(w http.ResponseWriter, r *http.Request) {
		if ca == nil {
			http.Error(w, "HTTPS no disponible en esta computadora", 404)
			return
		}
		w.Header().Set("Content-Type", "application/x-x509-ca-cert")
		w.Header().Set("Content-Disposition", `attachment; filename="DanzApp-certificado.crt"`)
		w.Write(ca.der)
	})
	mux.HandleFunc("/api/judge/", func(w http.ResponseWriter, r *http.Request) { judgeAPI(s, w, r) })
	mux.HandleFunc("/api/judge-audio/", func(w http.ResponseWriter, r *http.Request) { audioJuez(s, w, r) })
	rutasAudioMesa(s, mux)
	rutasAcceso(s, mux)
	rutasConflictos(s, mux)
	rutasDiagnostico(s, mux)
	rutasVerificar(s, mux)
	mux.HandleFunc("/api/dev-login", ingresoDesarrollador(s.dir))
	mux.HandleFunc("/juez/", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != "GET" {
			http.Error(w, "método no permitido", 405)
			return
		}
		b, _ := webFiles.ReadFile("web/index.html")
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		w.Write(b)
	})
	mux.HandleFunc("/api/health", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			http.Error(w, "método no permitido", http.StatusMethodNotAllowed)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		io.WriteString(w, `{"ok":true}`)
	})
	mux.HandleFunc("/api/scores", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch r.Method {
		case http.MethodPost:
			var score Score
			dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20))
			dec.DisallowUnknownFields()
			if err := dec.Decode(&score); err != nil {
				http.Error(w, "datos inválidos", http.StatusBadRequest)
				return
			}
			if score.RoutineID == "" || score.JudgeID == "" || len(score.Values) == 0 {
				http.Error(w, "faltan datos", http.StatusBadRequest)
				return
			}
			if err := s.saveScore(r.Context(), score); err != nil {
				http.Error(w, "no se pudo guardar la calificación", http.StatusInternalServerError)
				return
			}
			w.WriteHeader(http.StatusCreated)
			io.WriteString(w, `{"saved":true}`)
		case http.MethodGet:
			routine, judge := r.URL.Query().Get("routine_id"), r.URL.Query().Get("judge_id")
			if routine == "" || judge == "" {
				http.Error(w, "faltan datos", http.StatusBadRequest)
				return
			}
			score, err := s.getScore(r.Context(), routine, judge)
			if errors.Is(err, sql.ErrNoRows) {
				http.Error(w, "no encontrada", http.StatusNotFound)
				return
			}
			if err != nil {
				http.Error(w, "error de lectura", http.StatusInternalServerError)
				return
			}
			json.NewEncoder(w).Encode(score)
		default:
			http.Error(w, "método no permitido", http.StatusMethodNotAllowed)
		}
	})
	mux.HandleFunc("/api/state", func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodGet:
			var data sql.NullString
			var version int64
			err := s.db.QueryRowContext(r.Context(), `SELECT (SELECT data FROM event_state WHERE id=1),version FROM event_revision WHERE id=1`).Scan(&data, &version)
			if err != nil {
				http.Error(w, "error de lectura", 500)
				return
			}
			w.Header().Set("Content-Type", "application/json")
			w.Header().Set("X-Event-Version", strconv.FormatInt(version, 10))
			if data.Valid {
				io.WriteString(w, data.String)
			} else {
				io.WriteString(w, "null")
			}
		case http.MethodPut:
			version, err := strconv.ParseInt(r.Header.Get("X-Event-Version"), 10, 64)
			if err != nil || version < 0 {
				http.Error(w, "versión requerida", 400)
				return
			}
			b, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 8<<20))
			if err != nil || !json.Valid(b) {
				http.Error(w, "datos inválidos", 400)
				return
			}
			tx, err := s.db.BeginTx(r.Context(), nil)
			if err != nil {
				http.Error(w, "error de base", 500)
				return
			}
			defer tx.Rollback()
			result, err := tx.ExecContext(r.Context(), `UPDATE event_revision SET version=version+1 WHERE id=1 AND version=?`, version)
			if err != nil {
				http.Error(w, "error de guardado", 500)
				return
			}
			n, err := result.RowsAffected()
			if err != nil {
				http.Error(w, "error de guardado", 500)
				return
			}
			if n != 1 {
				http.Error(w, "conflicto de versión", 409)
				return
			}
			_, err = tx.ExecContext(r.Context(), `INSERT INTO event_state(id,data) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data`, string(b))
			if err != nil {
				http.Error(w, "error de guardado", 500)
				return
			}
			if err = tx.Commit(); err != nil {
				http.Error(w, "error de guardado", 500)
				return
			}
			w.Header().Set("X-Event-Version", strconv.FormatInt(version+1, 10))
			w.WriteHeader(204)
		default:
			http.Error(w, "método no permitido", 405)
		}
	})
	sub, _ := fs.Sub(webFiles, "web")
	mux.Handle("/", http.FileServer(http.FS(sub)))
	return recuperarPanicos(s, registroRespuestas(s, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			if origin := r.Header.Get("Origin"); origin != "" {
				u, err := url.Parse(origin)
				if err != nil || u.Host != r.Host || (u.Scheme != "http" && u.Scheme != "https") {
					http.Error(w, "origen no permitido", 403)
					return
				}
			}
		}
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "no-referrer")
		// Las tablets de los jueces solo acceden a su planilla, a su API y a los archivos estáticos (JS, CSS, fuentes).
		judgePath := strings.HasPrefix(r.URL.Path, "/juez/") || strings.HasPrefix(r.URL.Path, "/api/judge/") ||
			strings.HasPrefix(r.URL.Path, "/api/judge-audio/") || strings.HasPrefix(r.URL.Path, "/api/judge-diag/") || r.URL.Path == "/sw.js" || strings.HasPrefix(r.URL.Path, "/assets/") ||
			esRutaPublica(r.URL.Path)
		// Desde otro dispositivo, la mesa y el ingreso con PIN van solo por HTTPS (el PIN y la cookie
		// de sesión no viajan sin cifrar por el Wi-Fi). Las planillas de los jueces siguen por HTTP.
		mesaRemota := !isLocal(r) && (!judgePath || r.URL.Path == "/acceso" || r.URL.Path == "/api/admin-login")
		if mesaRemota && r.TLS == nil && ca != nil && hostIPPrivada(r.Host) {
			host, _, err := net.SplitHostPort(r.Host)
			if err != nil {
				host = r.Host
			}
			if r.Method == http.MethodGet || r.Method == http.MethodHead {
				destino := "https://" + net.JoinHostPort(host, puertoHTTPS) + r.URL.RequestURI()
				http.Redirect(w, r, destino, http.StatusTemporaryRedirect)
				return
			}
			http.Error(w, "por seguridad, la mesa desde otro dispositivo se usa por HTTPS", 403)
			return
		}
		// La mesa: libre en esta computadora; desde otro dispositivo, con PIN (ver acceso.go).
		if !judgePath && !s.accesoMesa(r) {
			if !isLocal(r) && hostIPPrivada(r.Host) && r.Method == http.MethodGet && !strings.HasPrefix(r.URL.Path, "/api/") {
				http.Redirect(w, r, "/acceso", http.StatusSeeOther)
				return
			}
			http.Error(w, "solo disponible en la computadora del organizador o con el PIN de la mesa", 403)
			return
		}
		mux.ServeHTTP(w, r)
	})))
}
func main() {
	if runtime.GOOS == "linux" && os.Getenv("DANZAPP_TERMINAL") != "1" && !isatty.IsTerminal(os.Stdin.Fd()) {
		exe, err := os.Executable()
		if err == nil {
			args := append([]string{exe}, os.Args[1:]...)
			quoted := make([]string, len(args))
			for i, arg := range args {
				quoted[i] = strconv.Quote(arg)
			}
			cmd := exec.Command("x-terminal-emulator", "-e", strings.Join(quoted, " "))
			cmd.Env = append(os.Environ(), "DANZAPP_TERMINAL=1")
			if cmd.Start() == nil {
				return
			}
		}
		fmt.Fprintln(os.Stderr, "No se pudo abrir una terminal. Ejecutá DanzApp desde una terminal.")
		return
	}
	exe, err := os.Executable()
	if err != nil {
		log.Fatal(err)
	}
	dbPath := flag.String("db", filepath.Join(filepath.Dir(exe), "danzapp.db"), "archivo de base de datos")
	addr := flag.String("addr", "0.0.0.0:3000", "dirección de escucha")
	addrHTTPS := flag.String("https", "0.0.0.0:3443", "dirección de escucha HTTPS (vacío para desactivar)")
	claveDev := flag.String("clave-desarrollador", "", "crea desarrollador.json con usuario:clave y termina")
	pinMesa := flag.String("pin-mesa", "", "cambia el PIN para usar la mesa desde otros dispositivos y termina")
	flag.Parse()
	if *pinMesa != "" {
		s, err := openStore(*dbPath)
		if err == nil {
			err = s.guardarPIN(*pinMesa)
			s.Close()
		}
		if err != nil {
			log.Fatal(err)
		}
		fmt.Println("Listo: PIN de la mesa actualizado; se cerraron las sesiones de otros dispositivos.")
		return
	}
	if *claveDev != "" {
		if err := guardarCredencialDesarrollador(filepath.Dir(*dbPath), *claveDev); err != nil {
			log.Fatal(err)
		}
		fmt.Println("Listo: se guardó " + archivoDesarrollador + " en la carpeta del programa.")
		return
	}
	s, err := openStore(*dbPath)
	if err != nil {
		log.Fatal(err)
	}
	defer s.Close()
	listener, err := net.Listen("tcp", *addr)
	if err != nil {
		log.Fatalf("No se pudo iniciar: %v. Puede que DanzApp ya esté abierto.", err)
	}
	url := "http://127.0.0.1:" + strconv.Itoa(listener.Addr().(*net.TCPAddr).Port) + "/"
	fmt.Printf("DanzApp en desarrollo: %s\n", url)
	if err := openBrowser(url); err != nil {
		fmt.Printf("No se pudo abrir el navegador automáticamente. Abrí %s\n", url)
	}
	h := handler(s)
	s.registrar("INFO", "servidor", fmt.Sprintf("DanzApp iniciado (versión %s, %s/%s, red %s)", Version, runtime.GOOS, runtime.GOARCH, lanHost(listener.Addr().String())))
	if *addrHTTPS != "" {
		iniciarHTTPS(*addrHTTPS, filepath.Dir(*dbPath), strconv.Itoa(listener.Addr().(*net.TCPAddr).Port), h)
	}
	log.Fatal(http.Serve(listener, h))
}

func browserCommand(goos, url string) (string, []string) {
	switch goos {
	case "windows":
		return "rundll32", []string{"url.dll,FileProtocolHandler", url}
	case "darwin":
		return "open", []string{url}
	default:
		return "xdg-open", []string{url}
	}
}
func openBrowser(url string) error {
	name, args := browserCommand(runtime.GOOS, url)
	return exec.Command(name, args...).Start()
}

func isLocal(r *http.Request) bool {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return false
	}
	ip := net.ParseIP(host)
	return ip != nil && ip.IsLoopback()
}

// loopbackHost evita ataques de DNS rebinding: una página externa que logre
// resolver su dominio a 127.0.0.1 llega con su propio nombre en Host, no con
// localhost, y queda rechazada para la vista de administrador.
func loopbackHost(hostport string) bool {
	host, _, err := net.SplitHostPort(hostport)
	if err != nil {
		host = strings.Trim(hostport, "[]")
	}
	if strings.EqualFold(host, "localhost") {
		return true
	}
	ip := net.ParseIP(host)
	return ip != nil && ip.IsLoopback()
}
func lanHost(hostport string) string {
	_, port, err := net.SplitHostPort(hostport)
	if err != nil {
		port = "3000"
	}
	conn, err := net.Dial("udp", "192.0.2.1:80")
	if err != nil {
		return ""
	}
	defer conn.Close()
	ip := conn.LocalAddr().(*net.UDPAddr).IP
	if ip == nil || ip.IsLoopback() {
		return ""
	}
	return net.JoinHostPort(ip.String(), port)
}
func judgeAPI(s *Store, w http.ResponseWriter, r *http.Request) {
	code := strings.TrimPrefix(r.URL.Path, "/api/judge/")
	if code == "" || strings.Contains(code, "/") {
		http.Error(w, "enlace inválido", 404)
		return
	}
	if r.Method != "GET" && r.Method != "POST" {
		http.Error(w, "método no permitido", 405)
		return
	}
	if r.Method == "GET" {
		state, juezID, err := judgeState(r.Context(), s, code)
		if err != nil {
			http.Error(w, "juez no encontrado", 404)
			return
		}
		s.marcarVista(juezID, ipCliente(r))
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		json.NewEncoder(w).Encode(state)
		return
	}
	var input struct {
		RoutineID      string             `json:"routine_id"`
		Values         map[string]float64 `json:"values"`
		OutOfOrder     bool               `json:"out_of_order"`
		ScheduledOrder any                `json:"scheduled_order"`
		ActualOrder    any                `json:"actual_order"`
		// Nota guardada en la tablet sin conexión: solo se acepta si la mesa sigue teniendo
		// la misma nota que la tablet conocía (ExpectedValues; null = ninguna).
		Queued         bool               `json:"queued"`
		ExpectedValues map[string]float64 `json:"expected_values"`
	}
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20))
	dec.DisallowUnknownFields()
	if dec.Decode(&input) != nil {
		http.Error(w, "datos inválidos", 400)
		return
	}
	tx, err := s.db.BeginTx(r.Context(), nil)
	if err != nil {
		http.Error(w, "error de base", 500)
		return
	}
	defer tx.Rollback()
	var raw string
	if tx.QueryRowContext(r.Context(), "SELECT data FROM event_state WHERE id=1").Scan(&raw) != nil {
		http.Error(w, "evento no encontrado", 404)
		return
	}
	var data map[string]json.RawMessage
	if json.Unmarshal([]byte(raw), &data) != nil {
		http.Error(w, "datos inválidos", 500)
		return
	}
	id, ok := findJudge(data, code)
	if !ok {
		http.Error(w, "juez no encontrado", 404)
		return
	}
	var routines []struct {
		ID     string `json:"id"`
		Closed bool   `json:"closed"`
	}
	json.Unmarshal(data["routines"], &routines)
	found, closed := false, false
	for _, v := range routines {
		if v.ID == input.RoutineID {
			found, closed = true, v.Closed
		}
	}
	if !found {
		http.Error(w, "rutina no encontrada", 400)
		return
	}
	if closed {
		http.Error(w, "la categoría de esta rutina está cerrada", 409)
		return
	}
	if mesaCargando(data, id, input.RoutineID) {
		http.Error(w, "la mesa está cargando tu nota para esta rutina", 423)
		return
	}
	var criteria []struct {
		ID       string   `json:"id"`
		Name     string   `json:"name"`
		Min      float64  `json:"min"`
		Max      float64  `json:"max"`
		Weight   *float64 `json:"weight"`
		Decimals *bool    `json:"decimals"`
	}
	if json.Unmarshal(data["criteria"], &criteria) != nil || len(criteria) == 0 {
		http.Error(w, "la mesa no tiene criterios de puntuación configurados", 400)
		return
	}
	for _, c := range criteria {
		if c.Max <= c.Min || (c.Weight != nil && *c.Weight <= 0) {
			http.Error(w, fmt.Sprintf("el criterio %s está mal configurado en la mesa (mínimo %g, máximo %g)", c.Name, c.Min, c.Max), 400)
			return
		}
	}
	if len(input.Values) != len(criteria) {
		http.Error(w, "los criterios cambiaron; recargá la página", 400)
		return
	}
	for _, c := range criteria {
		v, ok := input.Values[c.ID]
		if !ok {
			http.Error(w, "los criterios cambiaron; recargá la página", 400)
			return
		}
		if v < c.Min || v > c.Max {
			http.Error(w, fmt.Sprintf("la nota de %s tiene que estar entre %g y %g", c.Name, c.Min, c.Max), 400)
			return
		}
		if c.Decimals != nil && !*c.Decimals && v != math.Trunc(v) {
			http.Error(w, fmt.Sprintf("%s solo admite números enteros", c.Name), 400)
			return
		}
	}
	var scores map[string]map[string]json.RawMessage
	json.Unmarshal(data["scores"], &scores)
	if scores == nil {
		scores = map[string]map[string]json.RawMessage{}
	}
	if scores[id] == nil {
		scores[id] = map[string]json.RawMessage{}
	}
	if input.Queued {
		var current struct {
			Values map[string]float64 `json:"values"`
		}
		if raw, ok := scores[id][input.RoutineID]; ok {
			json.Unmarshal(raw, &current)
		}
		if !sameValues(current.Values, input.ExpectedValues) {
			// Se conserva la nota de la mesa y la de la tablet queda guardada para que la mesa elija.
			if guardarConflicto(tx, input.RoutineID, id, input.Values) == nil {
				tx.Commit()
			}
			http.Error(w, "conflicto: la mesa ya tenía otra nota tuya para esta rutina; va a comparar las dos y elegir", 409)
			return
		}
	}
	score, _ := json.Marshal(map[string]any{"values": input.Values, "comment": "", "outOfOrder": input.OutOfOrder, "scheduledOrder": input.ScheduledOrder, "actualOrder": input.ActualOrder})
	scores[id][input.RoutineID] = score
	data["scores"], _ = json.Marshal(scores)
	updated, _ := json.Marshal(data)
	if _, err = tx.ExecContext(r.Context(), "UPDATE event_state SET data=? WHERE id=1", string(updated)); err != nil {
		http.Error(w, "error de guardado", 500)
		return
	}
	if _, err = tx.ExecContext(r.Context(), "UPDATE event_revision SET version=version+1 WHERE id=1"); err != nil {
		http.Error(w, "error de guardado", 500)
		return
	}
	if tx.Commit() != nil {
		http.Error(w, "error de guardado", 500)
		return
	}
	w.WriteHeader(204)
}
func sameValues(a, b map[string]float64) bool {
	if len(a) != len(b) {
		return false
	}
	for k, v := range a {
		if w, ok := b[k]; !ok || w != v {
			return false
		}
	}
	return true
}

func findJudge(data map[string]json.RawMessage, code string) (string, bool) {
	var judges []struct {
		ID      string `json:"id"`
		Code    string `json:"code"`
		Retired bool   `json:"retired"`
	}
	json.Unmarshal(data["judges"], &judges)
	for _, j := range judges {
		// Un juez retirado conserva sus notas, pero su enlace deja de funcionar.
		if j.Code == code && j.ID != "" && !j.Retired {
			return j.ID, true
		}
	}
	return "", false
}
func judgeState(ctx context.Context, s *Store, code string) (map[string]json.RawMessage, string, error) {
	var raw string
	if err := s.db.QueryRowContext(ctx, "SELECT data FROM event_state WHERE id=1").Scan(&raw); err != nil {
		return nil, "", err
	}
	var data map[string]json.RawMessage
	if err := json.Unmarshal([]byte(raw), &data); err != nil {
		return nil, "", err
	}
	id, ok := findJudge(data, code)
	if !ok {
		return nil, "", errors.New("juez desconocido")
	}
	var judges []json.RawMessage
	json.Unmarshal(data["judges"], &judges)
	var selected []json.RawMessage
	for _, j := range judges {
		var entry struct {
			ID string `json:"id"`
		}
		json.Unmarshal(j, &entry)
		if entry.ID == id {
			selected = append(selected, j)
		}
	}
	data["judges"], _ = json.Marshal(selected)
	var scores map[string]json.RawMessage
	json.Unmarshal(data["scores"], &scores)
	data["scores"], _ = json.Marshal(map[string]json.RawMessage{id: scores[id]})
	for k := range data {
		if k != "event" && k != "categories" && k != "criteria" && k != "discard" && k != "judges" && k != "routines" && k != "scores" {
			delete(data, k)
		}
	}
	return data, id, nil
}

// mesaCargando: la mesa marcó que está cargando la nota de este juez para esta rutina (vence a los
// 10 minutos por si la mesa se cerró sin liberarla).
func mesaCargando(data map[string]json.RawMessage, juez, rutina string) bool {
	var evento struct {
		CargaMesa *struct {
			JudgeID   string `json:"judgeId"`
			RoutineID string `json:"routineId"`
			Desde     string `json:"desde"`
		} `json:"cargaMesa"`
	}
	json.Unmarshal(data["event"], &evento)
	c := evento.CargaMesa
	if c == nil || c.JudgeID != juez || c.RoutineID != rutina {
		return false
	}
	desde, err := time.Parse(time.RFC3339, c.Desde)
	return err == nil && time.Since(desde) < 10*time.Minute
}
