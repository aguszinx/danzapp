package main

// Acceso a la mesa desde otro dispositivo de la red.
//
// En la computadora que ejecuta DanzApp la mesa se usa sin PIN. Desde otro dispositivo hay que
// ingresar el PIN de administración: el navegador recibe una cookie de sesión que se mantiene al
// recargar, hasta cerrar sesión o hasta que se cambie el PIN (eso cierra todas las sesiones).
// El PIN se guarda en la base como hash con sal, nunca en el código. Si no hay PIN configurado,
// la mesa solo funciona desde esta computadora. Para olvidos: se cambia desde esta computadora,
// sin borrar notas ni configuración.

import (
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"net"
	"net/http"
	"strings"
	"sync"
	"time"
)

const cookieSesion = "danzapp_mesa"

func crearTablasAcceso(db *sql.DB) error {
	for _, q := range []string{
		`CREATE TABLE IF NOT EXISTS admin_pin (id INTEGER PRIMARY KEY CHECK(id=1), sal TEXT NOT NULL, hash TEXT NOT NULL)`,
		`CREATE TABLE IF NOT EXISTS admin_sesiones (token_hash TEXT PRIMARY KEY, creada TEXT NOT NULL)`,
	} {
		if _, err := db.Exec(q); err != nil {
			return err
		}
	}
	return nil
}

func aleatorio(n int) (string, error) {
	b := make([]byte, n)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return hex.EncodeToString(b), nil
}

func hashTexto(texto string) string {
	suma := sha256.Sum256([]byte(texto))
	return hex.EncodeToString(suma[:])
}

// guardarPIN cambia el PIN y cierra todas las sesiones remotas.
func (s *Store) guardarPIN(pin string) error {
	pin = strings.TrimSpace(pin)
	if len(pin) < 4 || len(pin) > 32 {
		return errors.New("el PIN tiene que tener entre 4 y 32 caracteres")
	}
	sal, err := aleatorio(16)
	if err != nil {
		return err
	}
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err = tx.Exec(`INSERT INTO admin_pin(id,sal,hash) VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET sal=excluded.sal,hash=excluded.hash`, sal, hashClave(sal, pin)); err != nil {
		return err
	}
	if _, err = tx.Exec(`DELETE FROM admin_sesiones`); err != nil {
		return err
	}
	return tx.Commit()
}

func (s *Store) pinConfigurado() bool {
	var n int
	s.db.QueryRow(`SELECT COUNT(*) FROM admin_pin`).Scan(&n)
	return n > 0
}

func (s *Store) pinCorrecto(pin string) bool {
	var sal, hash string
	if s.db.QueryRow(`SELECT sal,hash FROM admin_pin WHERE id=1`).Scan(&sal, &hash) != nil {
		return false
	}
	return subtle.ConstantTimeCompare([]byte(hashClave(sal, strings.TrimSpace(pin))), []byte(hash)) == 1
}

func (s *Store) sesionValida(r *http.Request) bool {
	cookie, err := r.Cookie(cookieSesion)
	if err != nil || cookie.Value == "" {
		return false
	}
	var n int
	s.db.QueryRow(`SELECT COUNT(*) FROM admin_sesiones WHERE token_hash=?`, hashTexto(cookie.Value)).Scan(&n)
	return n > 0
}

// hostIPPrivada: desde otro dispositivo la mesa se abre por IP de red local (no por nombre),
// así una página externa no puede usar DNS rebinding para hablar con DanzApp.
func hostIPPrivada(hostport string) bool {
	host, _, err := net.SplitHostPort(hostport)
	if err != nil {
		host = hostport
	}
	ip := net.ParseIP(host)
	return ip != nil && (esPrivada(ip) || ip.IsLoopback())
}

// accesoMesa dice si la petición puede usar la mesa: local, o remota con sesión válida.
func (s *Store) accesoMesa(r *http.Request) bool {
	if isLocal(r) && loopbackHost(r.Host) {
		return true
	}
	return hostIPPrivada(r.Host) && s.sesionValida(r)
}

// Freno de intentos: 5 PIN incorrectos seguidos desde una dirección la bloquean 1 minuto.
type frenoIntentos struct {
	mu     sync.Mutex
	fallos map[string]int
	hasta  map[string]time.Time
}

var freno = &frenoIntentos{fallos: map[string]int{}, hasta: map[string]time.Time{}}

func (f *frenoIntentos) bloqueado(ip string) bool {
	f.mu.Lock()
	defer f.mu.Unlock()
	return time.Now().Before(f.hasta[ip])
}
func (f *frenoIntentos) registrar(ip string, ok bool) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if ok {
		delete(f.fallos, ip)
		return
	}
	f.fallos[ip]++
	if f.fallos[ip] >= 5 {
		f.hasta[ip] = time.Now().Add(time.Minute)
		f.fallos[ip] = 0
	}
}

func ipCliente(r *http.Request) string {
	host, _, _ := net.SplitHostPort(r.RemoteAddr)
	return host
}

func responderJSON(w http.ResponseWriter, codigo int, datos any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(codigo)
	json.NewEncoder(w).Encode(datos)
}

// rutasAcceso: ingreso con PIN (público), estado de la sesión, cierre y cambio de PIN.
func rutasAcceso(s *Store, mux *http.ServeMux) {
	mux.HandleFunc("/acceso", func(w http.ResponseWriter, r *http.Request) { paginaConDatos(w, "acceso.html") })
	mux.HandleFunc("/api/admin-login", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, "método no permitido", 405)
			return
		}
		ip := ipCliente(r)
		if freno.bloqueado(ip) {
			responderJSON(w, 429, map[string]string{"error": "Demasiados intentos. Esperá un minuto y probá de nuevo."})
			return
		}
		if !s.pinConfigurado() {
			responderJSON(w, 403, map[string]string{"error": "El acceso desde otros dispositivos está desactivado: configurá un PIN en la computadora de la mesa."})
			return
		}
		var pedido struct {
			PIN string `json:"pin"`
		}
		json.NewDecoder(http.MaxBytesReader(w, r.Body, 1024)).Decode(&pedido)
		ok := s.pinCorrecto(pedido.PIN)
		freno.registrar(ip, ok)
		if !ok {
			time.Sleep(400 * time.Millisecond)
			responderJSON(w, 401, map[string]string{"error": "PIN incorrecto."})
			return
		}
		token, err := aleatorio(32)
		if err == nil {
			_, err = s.db.Exec(`INSERT INTO admin_sesiones(token_hash,creada) VALUES(?,?)`, hashTexto(token), time.Now().UTC().Format(time.RFC3339))
		}
		if err != nil {
			http.Error(w, "no se pudo iniciar la sesión", 500)
			return
		}
		http.SetCookie(w, &http.Cookie{
			Name: cookieSesion, Value: token, Path: "/", HttpOnly: true, SameSite: http.SameSiteStrictMode,
			Secure: r.TLS != nil, MaxAge: 60 * 60 * 24 * 365,
		})
		responderJSON(w, 200, map[string]bool{"ok": true})
	})
	// Las siguientes pasan por el control de acceso de la mesa (ver handler).
	mux.HandleFunc("/api/admin-session", func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodGet:
			responderJSON(w, 200, map[string]bool{"local": isLocal(r) && loopbackHost(r.Host), "pinConfigurado": s.pinConfigurado()})
		case http.MethodDelete: // cerrar esta sesión
			if c, err := r.Cookie(cookieSesion); err == nil {
				s.db.Exec(`DELETE FROM admin_sesiones WHERE token_hash=?`, hashTexto(c.Value))
			}
			http.SetCookie(w, &http.Cookie{Name: cookieSesion, Value: "", Path: "/", MaxAge: -1})
			w.WriteHeader(204)
		default:
			http.Error(w, "método no permitido", 405)
		}
	})
	mux.HandleFunc("/api/admin-pin", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPut {
			http.Error(w, "método no permitido", 405)
			return
		}
		var pedido struct {
			PIN string `json:"pin"`
		}
		json.NewDecoder(http.MaxBytesReader(w, r.Body, 1024)).Decode(&pedido)
		if err := s.guardarPIN(pedido.PIN); err != nil {
			responderJSON(w, 400, map[string]string{"error": err.Error()})
			return
		}
		responderJSON(w, 200, map[string]bool{"ok": true})
	})
}
