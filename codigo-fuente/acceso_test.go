package main

import (
	"bytes"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"
)

func TestRemoteDeskNeedsPINAndPINChangeClosesSessions(t *testing.T) {
	s, err := openStore(filepath.Join(t.TempDir(), "event.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	h := handler(s)
	pedir := func(metodo, ruta, cuerpo string, cookie *http.Cookie) *httptest.ResponseRecorder {
		r := httptest.NewRequest(metodo, ruta, bytes.NewBufferString(cuerpo))
		r.RemoteAddr, r.Host = "192.168.1.30:5000", "192.168.1.10:3000" // otro dispositivo de la red
		if cookie != nil {
			r.AddCookie(cookie)
		}
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w
	}
	if w := pedir("GET", "/", "", nil); w.Code != http.StatusSeeOther || w.Header().Get("Location") != "/acceso" {
		t.Fatal("sin sesión debería ir a /acceso", w.Code)
	}
	if w := pedir("GET", "/api/state", "", nil); w.Code != 403 {
		t.Fatal("API sin sesión", w.Code)
	}
	if w := pedir("POST", "/api/admin-login", `{"pin":"1234"}`, nil); w.Code != 403 {
		t.Fatal("sin PIN configurado el acceso remoto debería estar desactivado", w.Code)
	}
	if err := s.guardarPIN("4321"); err != nil {
		t.Fatal(err)
	}
	if w := pedir("POST", "/api/admin-login", `{"pin":"0000"}`, nil); w.Code != 401 {
		t.Fatal("PIN incorrecto aceptado", w.Code)
	}
	w := pedir("POST", "/api/admin-login", `{"pin":"4321"}`, nil)
	if w.Code != 200 || len(w.Result().Cookies()) != 1 {
		t.Fatal("PIN correcto rechazado", w.Code)
	}
	sesion := w.Result().Cookies()[0]
	if !sesion.HttpOnly {
		t.Fatal("la cookie de sesión tiene que ser HttpOnly")
	}
	if w := pedir("GET", "/api/state", "", sesion); w.Code != 200 {
		t.Fatal("con sesión no entra", w.Code)
	}
	// Un nombre de dominio en Host (posible DNS rebinding) no sirve aunque tenga cookie.
	r := httptest.NewRequest("GET", "/api/state", nil)
	r.RemoteAddr, r.Host = "192.168.1.30:5000", "ataque.example:3000"
	r.AddCookie(sesion)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, r)
	if rec.Code != 403 {
		t.Fatal("aceptó un Host con nombre de dominio", rec.Code)
	}
	if err := s.guardarPIN("9999"); err != nil {
		t.Fatal(err)
	}
	if w := pedir("GET", "/api/state", "", sesion); w.Code != 403 {
		t.Fatal("cambiar el PIN no cerró la sesión", w.Code)
	}
	// En la computadora de la mesa no se pide PIN.
	r = httptest.NewRequest("GET", "/api/state", nil)
	r.RemoteAddr, r.Host = "127.0.0.1:1", "127.0.0.1:3000"
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, r)
	if rec.Code != 200 {
		t.Fatal("la computadora de la mesa pidió PIN", rec.Code)
	}
}

func TestPINBruteForceIsSlowedDown(t *testing.T) {
	s, err := openStore(filepath.Join(t.TempDir(), "event.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	s.guardarPIN("4321")
	h := handler(s)
	ultimo := 0
	for i := 0; i < 6; i++ {
		r := httptest.NewRequest("POST", "/api/admin-login", bytes.NewBufferString(`{"pin":"1111"}`))
		r.RemoteAddr, r.Host = "192.168.1.77:5000", "192.168.1.10:3000"
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		ultimo = w.Code
	}
	if ultimo != 429 {
		t.Fatal("no frenó los intentos", ultimo)
	}
}

func TestRemoteDeskIsRedirectedToHTTPS(t *testing.T) {
	autoridadLocal, err := cargarOCrearCA(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	anterior, puertoAnterior := ca, puertoHTTPS
	ca, puertoHTTPS = autoridadLocal, "3443"
	defer func() { ca, puertoHTTPS = anterior, puertoAnterior }()
	s, err := openStore(filepath.Join(t.TempDir(), "event.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	s.guardarPIN("4321")
	h := handler(s)
	pedir := func(metodo, ruta, cuerpo string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(metodo, ruta, bytes.NewBufferString(cuerpo))
		r.RemoteAddr, r.Host = "192.168.1.30:5000", "192.168.1.10:3000"
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w
	}
	if w := pedir("GET", "/acceso", ""); w.Code != http.StatusTemporaryRedirect || w.Header().Get("Location") != "https://192.168.1.10:3443/acceso" {
		t.Fatal("la página del PIN no pasó a HTTPS", w.Code, w.Header().Get("Location"))
	}
	if w := pedir("POST", "/api/admin-login", `{"pin":"4321"}`); w.Code != 403 {
		t.Fatal("aceptó el PIN por HTTP", w.Code)
	}
	if w := pedir("GET", "/juez/abc", ""); w.Code == http.StatusTemporaryRedirect {
		t.Fatal("la planilla del juez no debería redirigir")
	}
}
