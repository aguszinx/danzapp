package main

// Diagnóstico: registro de problemas y un informe para solucionarlos.
//
//   - diagnostico.log (en la carpeta del programa): arranques, errores del servidor y pedidos
//     rechazados (notas, audios, PIN). Nunca guarda notas, códigos de jueces ni contraseñas.
//     Al pasar 2 MB se renombra a diagnostico.log.1 y empieza uno nuevo.
//   - Las tablets mandan cada 30 s su estado (notas y audios pendientes, conexión, navegador) y
//     los errores que tuvieron; así la mesa sabe qué tablets no responden.
//   - GET /api/diagnostico/informe arma un ZIP con un resumen legible, problemas detectados con
//     qué hacer, el estado de cada tablet y el registro.

import (
	"archive/zip"
	"bufio"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"runtime"
	"runtime/debug"
	"sort"
	"strings"
	"sync"
	"time"
)

// Version se puede fijar al compilar: go build -ldflags "-X main.Version=1.2.0"
var Version = "desarrollo"

const (
	archivoDiagnostico = "diagnostico.log"
	maxDiagnostico     = 2 << 20
)

var (
	diagMu   sync.Mutex
	inicioAt = time.Now()
)

// codigoEnRuta oculta el código del juez en rutas como /api/judge/<código>.
var codigoEnRuta = regexp.MustCompile(`^(/api/(?:judge|judge-audio|judge-diag)/)[^/?]+`)

// registrar anota una línea en diagnostico.log.
func (s *Store) registrar(nivel, origen, mensaje string) {
	if s == nil || s.dir == "" {
		return
	}
	diagMu.Lock()
	defer diagMu.Unlock()
	ruta := filepath.Join(s.dir, archivoDiagnostico)
	if info, err := os.Stat(ruta); err == nil && info.Size() > maxDiagnostico {
		os.Rename(ruta, ruta+".1")
	}
	archivo, err := os.OpenFile(ruta, os.O_CREATE|os.O_WRONLY|os.O_APPEND, 0o644)
	if err != nil {
		return
	}
	defer archivo.Close()
	mensaje = strings.ReplaceAll(strings.TrimSpace(mensaje), "\n", " ")
	fmt.Fprintf(archivo, "%s\t%s\t%s\t%s\n", time.Now().Format("2006-01-02 15:04:05"), nivel, origen, mensaje)
}

// registroRespuestas envuelve el servidor y anota los pedidos a la API que fallaron.
type grabadorEstado struct {
	http.ResponseWriter
	estado int
	cuerpo strings.Builder
}

func (g *grabadorEstado) WriteHeader(estado int) {
	g.estado = estado
	g.ResponseWriter.WriteHeader(estado)
}
func (g *grabadorEstado) Write(b []byte) (int, error) {
	if g.estado == 0 {
		g.estado = 200
	}
	if g.estado >= 400 && g.cuerpo.Len() < 300 {
		g.cuerpo.Write(b)
	}
	return g.ResponseWriter.Write(b)
}

func registroRespuestas(s *Store, siguiente http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		g := &grabadorEstado{ResponseWriter: w}
		siguiente.ServeHTTP(g, r)
		if g.estado < 500 {
			return // los rechazos normales (nota fuera de rango, PIN incorrecto…) no son fallas
		}
		ruta := codigoEnRuta.ReplaceAllString(r.URL.Path, "${1}…")
		s.registrar("ERROR", ipCliente(r), fmt.Sprintf("%s %s → %d %s", r.Method, ruta, g.estado, strings.TrimSpace(g.cuerpo.String())))
	})
}

// recuperarPanicos evita que un error inesperado corte el servidor: lo anota con su origen y
// responde 500.
func recuperarPanicos(s *Store, siguiente http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		defer func() {
			if p := recover(); p != nil {
				pila := strings.ReplaceAll(string(debug.Stack()), "\n", " | ")
				s.registrar("ERROR", ipCliente(r), fmt.Sprintf("falla interna en %s %s: %v · %s", r.Method, codigoEnRuta.ReplaceAllString(r.URL.Path, "${1}…"), p, recortar(pila, 1500)))
				http.Error(w, "error interno", 500)
			}
		}()
		siguiente.ServeHTTP(w, r)
	})
}

// --- estado de las tablets ---

func crearTablaDiagnostico(s *Store) error {
	_, err := s.db.Exec(`CREATE TABLE IF NOT EXISTS diag_tablets (judge_id TEXT PRIMARY KEY, visto TEXT NOT NULL, ip TEXT NOT NULL, dispositivo TEXT NOT NULL DEFAULT '', estado TEXT NOT NULL DEFAULT '{}')`)
	return err
}

// marcarVista anota que la tablet de un juez respondió (cada lectura de su planilla).
func (s *Store) marcarVista(juez, ip string) {
	s.db.Exec(`INSERT INTO diag_tablets(judge_id,visto,ip) VALUES(?,?,?) ON CONFLICT(judge_id) DO UPDATE SET visto=excluded.visto, ip=excluded.ip`,
		juez, time.Now().UTC().Format(time.RFC3339), ip)
}

type estadoTablet struct {
	NotasPendientes  int     `json:"notasPendientes"`
	AudiosPendientes int     `json:"audiosPendientes"`
	SinConexionSeg   float64 `json:"sinConexionSeg"`
	HTTPS            bool    `json:"https"`
	PuedeGrabar      bool    `json:"puedeGrabar"`
	MotivoSinGrabar  string  `json:"motivoSinGrabar"`
	TrabadoSeg       int     `json:"trabadoSeg"` // hace cuánto la tablet está online pero no logra enviar sus notas
}

// diagnosticoJuez: POST /api/judge-diag/<código> con el estado de la tablet y sus errores.
func diagnosticoJuez(s *Store, w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "método no permitido", 405)
		return
	}
	var raw string
	if s.db.QueryRow("SELECT data FROM event_state WHERE id=1").Scan(&raw) != nil {
		http.Error(w, "evento no encontrado", 404)
		return
	}
	var datos map[string]json.RawMessage
	json.Unmarshal([]byte(raw), &datos)
	juez, ok := findJudge(datos, strings.TrimPrefix(r.URL.Path, "/api/judge-diag/"))
	if !ok {
		http.Error(w, "juez no encontrado", 404)
		return
	}
	var pedido struct {
		Dispositivo string       `json:"dispositivo"`
		Estado      estadoTablet `json:"estado"`
		Eventos     []struct {
			Fecha   string `json:"fecha"`
			Tipo    string `json:"tipo"`
			Mensaje string `json:"mensaje"`
		} `json:"eventos"`
	}
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 64<<10)).Decode(&pedido) != nil {
		http.Error(w, "datos inválidos", 400)
		return
	}
	estado, _ := json.Marshal(pedido.Estado)
	if len(pedido.Dispositivo) > 300 {
		pedido.Dispositivo = pedido.Dispositivo[:300]
	}
	s.db.Exec(`INSERT INTO diag_tablets(judge_id,visto,ip,dispositivo,estado) VALUES(?,?,?,?,?)
		ON CONFLICT(judge_id) DO UPDATE SET visto=excluded.visto, ip=excluded.ip, dispositivo=excluded.dispositivo, estado=excluded.estado`,
		juez, time.Now().UTC().Format(time.RFC3339), ipCliente(r), pedido.Dispositivo, string(estado))
	nombre := nombreJuez(datos, juez)
	for i, e := range pedido.Eventos {
		if i >= 50 {
			break
		}
		s.registrar("FALLA", "Tablet de "+nombre, fmt.Sprintf("%s: %s (%s)", e.Tipo, recortar(e.Mensaje, 600), e.Fecha))
	}
	w.WriteHeader(204)
}

func recortar(texto string, largo int) string {
	if len(texto) > largo {
		return texto[:largo] + "…"
	}
	return texto
}

func nombreJuez(datos map[string]json.RawMessage, id string) string {
	var jueces []struct {
		ID, Name string
		Retired  bool
	}
	json.Unmarshal(datos["judges"], &jueces)
	for _, j := range jueces {
		if j.ID == id {
			return j.Name
		}
	}
	return id
}

// --- informe ---

type tabletInforme struct {
	Juez        string       `json:"juez"`
	Retirado    bool         `json:"retirado"`
	Visto       string       `json:"ultima_conexion"`
	HaceSeg     int          `json:"hace_segundos"`
	IP          string       `json:"ip"`
	Dispositivo string       `json:"dispositivo"`
	Estado      estadoTablet `json:"estado"`
}

type problema struct {
	Gravedad string // "Grave" o "Aviso"
	Que      string
	Hacer    string
}

func (s *Store) estadoTablets(datos map[string]json.RawMessage) []tabletInforme {
	var jueces []struct {
		ID, Name string
		Retired  bool
	}
	json.Unmarshal(datos["judges"], &jueces)
	vistas := map[string]tabletInforme{}
	filas, err := s.db.Query(`SELECT judge_id,visto,ip,dispositivo,estado FROM diag_tablets`)
	if err == nil {
		for filas.Next() {
			var id, visto, ip, disp, estado string
			if filas.Scan(&id, &visto, &ip, &disp, &estado) == nil {
				t := tabletInforme{Visto: visto, IP: ip, Dispositivo: disp, HaceSeg: -1}
				if v, err := time.Parse(time.RFC3339, visto); err == nil {
					t.HaceSeg = int(time.Since(v).Seconds())
				}
				json.Unmarshal([]byte(estado), &t.Estado)
				vistas[id] = t
			}
		}
		filas.Close()
	}
	var lista []tabletInforme
	for _, j := range jueces {
		t, ok := vistas[j.ID]
		if !ok {
			t = tabletInforme{HaceSeg: -1}
		}
		t.Juez, t.Retirado = j.Name, j.Retired
		lista = append(lista, t)
	}
	return lista
}

// detectarProblemas revisa el estado y devuelve cada problema con qué hacer.
func (s *Store) detectarProblemas(datos map[string]json.RawMessage, tablets []tabletInforme, lineas []string) []problema {
	var p []problema
	for _, t := range tablets {
		// Trabado: la tablet se comunica con la mesa (está conectada) pero sus notas no llegan.
		if !t.Retirado && t.HaceSeg >= 0 && t.HaceSeg < 90 && t.Estado.NotasPendientes > 0 && t.Estado.TrabadoSeg > 120 {
			p = append(p, problema{"Grave", fmt.Sprintf("La tablet de %s está conectada pero hace %s que no logra entregar %d nota(s).", t.Juez, duracionLegible(t.Estado.TrabadoSeg), t.Estado.NotasPendientes), "No cierres la página en esa tablet. Cargá esas notas desde «Vista Juez» y descargá el informe para soporte."})
		}
	}
	var criterios []struct {
		Name     string
		Min, Max float64
		Weight   float64
	}
	json.Unmarshal(datos["criteria"], &criterios)
	for _, c := range criterios {
		if c.Max <= c.Min || c.Weight <= 0 {
			p = append(p, problema{"Grave", "El criterio " + c.Name + " está mal configurado.", "Corregí mínimo, máximo o peso en Configuración / Admin; mientras tanto los jueces no pueden enviar notas."})
		}
	}
	// Fallas recientes (última hora) del servidor y de las páginas, agrupadas.
	limite := time.Now().Add(-time.Hour).Format("2006-01-02 15:04:05")
	conteo := map[string]int{}
	for _, l := range lineas {
		partes := strings.SplitN(l, "\t", 4)
		if len(partes) == 4 && partes[0] >= limite && (partes[1] == "ERROR" || partes[1] == "FALLA") {
			conteo[partes[2]+": "+recortar(partes[3], 240)]++
		}
	}
	for mensaje, n := range conteo {
		p = append(p, problema{"Grave", fmt.Sprintf("Falla (%d vez/veces en la última hora) · %s", n, mensaje), sugerenciaError(mensaje)})
	}
	sort.SliceStable(p, func(i, j int) bool { return p[i].Gravedad == "Grave" && p[j].Gravedad != "Grave" })
	return p
}

func sugerenciaError(mensaje string) string {
	switch {
	case strings.Contains(mensaje, "guardado"), strings.Contains(mensaje, "base"):
		return "Puede ser falta de espacio o la carpeta en un pendrive de solo lectura. Liberá espacio o copiá DanzApp a una carpeta del disco y volvé a abrirlo."
	case strings.Contains(mensaje, "audio"):
		return "Revisá el espacio en disco: los audios se guardan en la carpeta «audios»."
	case strings.Contains(mensaje, "página"):
		return "La página tuvo un error inesperado. Recargala en ese dispositivo (las notas guardadas no se pierden) y mandá el informe a soporte."
	default:
		return "Mandá este informe a quien te dé soporte."
	}
}

func duracionLegible(segundos int) string {
	if segundos < 120 {
		return fmt.Sprintf("%d s", segundos)
	}
	if segundos < 7200 {
		return fmt.Sprintf("%d min", segundos/60)
	}
	return fmt.Sprintf("%d h", segundos/3600)
}

func (s *Store) leerRegistro() []string {
	var lineas []string
	for _, nombre := range []string{archivoDiagnostico + ".1", archivoDiagnostico} {
		archivo, err := os.Open(filepath.Join(s.dir, nombre))
		if err != nil {
			continue
		}
		lector := bufio.NewScanner(archivo)
		lector.Buffer(make([]byte, 64<<10), 1<<20)
		for lector.Scan() {
			lineas = append(lineas, lector.Text())
		}
		archivo.Close()
	}
	return lineas
}

// armarInforme escribe el ZIP del informe de diagnóstico.
func (s *Store) armarInforme(w io.Writer, hostLAN string) error {
	var raw string
	s.db.QueryRow("SELECT data FROM event_state WHERE id=1").Scan(&raw)
	var datos map[string]json.RawMessage
	json.Unmarshal([]byte(raw), &datos)
	tablets := s.estadoTablets(datos)
	lineas := s.leerRegistro()
	problemas := s.detectarProblemas(datos, tablets, lineas)

	var resumen strings.Builder
	fmt.Fprintf(&resumen, "INFORME DE DIAGNÓSTICO — DanzApp\nGenerado: %s\n\n", time.Now().Format("2006-01-02 15:04:05"))
	fmt.Fprintf(&resumen, "Versión: %s · Sistema: %s/%s · Abierto hace %s\n", Version, runtime.GOOS, runtime.GOARCH, duracionLegible(int(time.Since(inicioAt).Seconds())))
	fmt.Fprintf(&resumen, "Dirección en la red: %s · HTTPS: %v\n", hostLAN, ca != nil)
	if info, err := os.Stat(filepath.Join(s.dir, "danzapp.db")); err == nil {
		fmt.Fprintf(&resumen, "Tamaño de la base: %.1f MB\n", float64(info.Size())/1e6)
	}
	var rutinas, criterios []json.RawMessage
	json.Unmarshal(datos["routines"], &rutinas)
	json.Unmarshal(datos["criteria"], &criterios)
	audios, _ := s.listarAudios()
	fmt.Fprintf(&resumen, "Rutinas: %d · Criterios: %d · Audios recibidos: %d\n\n", len(rutinas), len(criterios), len(audios))
	if len(problemas) == 0 {
		resumen.WriteString("PROBLEMAS DETECTADOS: ninguno.\n\n")
	} else {
		fmt.Fprintf(&resumen, "PROBLEMAS DETECTADOS (%d)\n", len(problemas))
		for i, p := range problemas {
			fmt.Fprintf(&resumen, "\n%d. [%s] %s\n   Qué hacer: %s\n", i+1, p.Gravedad, p.Que, p.Hacer)
		}
		resumen.WriteString("\n")
	}
	resumen.WriteString("TABLETS\n")
	for _, t := range tablets {
		estado := "nunca se conectó"
		if t.HaceSeg >= 0 {
			estado = "última conexión hace " + duracionLegible(t.HaceSeg)
		}
		if t.Retirado {
			estado += " (retirado)"
		}
		fmt.Fprintf(&resumen, "- %s: %s · notas pendientes %d · audio pendiente %d · puede grabar: %v\n  %s\n",
			t.Juez, estado, t.Estado.NotasPendientes, t.Estado.AudiosPendientes, t.Estado.PuedeGrabar, t.Dispositivo)
	}
	resumen.WriteString("\nEl registro completo está en diagnostico.log (no incluye notas, códigos de jueces ni contraseñas).\n")

	z := zip.NewWriter(w)
	escribir := func(nombre string, contenido []byte) error {
		f, err := z.Create(nombre)
		if err == nil {
			_, err = f.Write(contenido)
		}
		return err
	}
	if err := escribir("resumen.txt", []byte(resumen.String())); err != nil {
		return err
	}
	tabletsJSON, _ := json.MarshalIndent(tablets, "", "  ")
	if err := escribir("tablets.json", tabletsJSON); err != nil {
		return err
	}
	// Configuración sin datos personales: criterios, categorías y cantidad de jueces/rutinas.
	config, _ := json.MarshalIndent(map[string]any{
		"criterios":  json.RawMessage(nonNull(datos["criteria"])),
		"categorias": json.RawMessage(nonNull(datos["categories"])),
		"descarte":   json.RawMessage(nonNull(datos["discard"])),
		"jueces":     len(tablets),
		"rutinas":    len(rutinas),
	}, "", "  ")
	if err := escribir("configuracion.json", config); err != nil {
		return err
	}
	if len(lineas) > 5000 {
		lineas = lineas[len(lineas)-5000:]
	}
	if err := escribir("diagnostico.log", []byte(strings.Join(lineas, "\n")+"\n")); err != nil {
		return err
	}
	return z.Close()
}

func nonNull(b json.RawMessage) json.RawMessage {
	if len(b) == 0 {
		return json.RawMessage("null")
	}
	return b
}

func rutasDiagnostico(s *Store, mux *http.ServeMux) {
	mux.HandleFunc("/api/judge-diag/", func(w http.ResponseWriter, r *http.Request) { diagnosticoJuez(s, w, r) })
	mux.HandleFunc("/api/diagnostico/informe", func(w http.ResponseWriter, r *http.Request) {
		nombre := "DanzApp informe " + time.Now().Format("2006-01-02 15-04") + ".zip"
		w.Header().Set("Content-Type", "application/zip")
		w.Header().Set("Content-Disposition", `attachment; filename="`+nombre+`"`)
		s.registrar("INFO", ipCliente(r), "Se generó un informe de diagnóstico")
		if err := s.armarInforme(w, lanHost(r.Host)); err != nil {
			http.Error(w, "no se pudo armar el informe", 500)
		}
	})
	mux.HandleFunc("/api/diagnostico/falla", func(w http.ResponseWriter, r *http.Request) {
		var pedido struct{ Tipo, Mensaje string }
		if r.Method != http.MethodPost || json.NewDecoder(http.MaxBytesReader(w, r.Body, 16<<10)).Decode(&pedido) != nil {
			http.Error(w, "datos inválidos", 400)
			return
		}
		s.registrar("FALLA", "Mesa ("+ipCliente(r)+")", pedido.Tipo+": "+recortar(pedido.Mensaje, 600))
		w.WriteHeader(204)
	})
	mux.HandleFunc("/api/diagnostico/tablets", func(w http.ResponseWriter, r *http.Request) {
		var raw string
		s.db.QueryRow("SELECT data FROM event_state WHERE id=1").Scan(&raw)
		var datos map[string]json.RawMessage
		json.Unmarshal([]byte(raw), &datos)
		var jueces []struct{ ID string }
		json.Unmarshal(datos["judges"], &jueces)
		lista := map[string]int{}
		filas, err := s.db.Query(`SELECT judge_id,visto FROM diag_tablets`)
		if err == nil {
			for filas.Next() {
				var id, visto string
				if filas.Scan(&id, &visto) == nil {
					if v, err := time.Parse(time.RFC3339, visto); err == nil {
						lista[id] = int(time.Since(v).Seconds())
					}
				}
			}
			filas.Close()
		}
		responderJSON(w, 200, lista)
	})
	mux.HandleFunc("/api/diagnostico/problemas", func(w http.ResponseWriter, r *http.Request) {
		var raw string
		s.db.QueryRow("SELECT data FROM event_state WHERE id=1").Scan(&raw)
		var datos map[string]json.RawMessage
		json.Unmarshal([]byte(raw), &datos)
		tablets := s.estadoTablets(datos)
		lista := []map[string]string{}
		for _, p := range s.detectarProblemas(datos, tablets, s.leerRegistro()) {
			lista = append(lista, map[string]string{"gravedad": p.Gravedad, "que": p.Que, "hacer": p.Hacer})
		}
		responderJSON(w, 200, lista)
	})
}
