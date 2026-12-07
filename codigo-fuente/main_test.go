package main

import (
	"bytes"
	"io/fs"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
)

func TestScoreHTTPCommitAndErrors(t *testing.T) {
	s, err := openStore(filepath.Join(t.TempDir(), "test.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	h := handler(s)
	req := httptest.NewRequest(http.MethodPost, "/api/scores", bytes.NewBufferString(`{"routine_id":"r1","judge_id":"j1","scores":{"tec":8.5}}`))
	w := httptest.NewRecorder()
	req.RemoteAddr = "127.0.0.1:1234"
	req.Host = "127.0.0.1:3000"
	h.ServeHTTP(w, req)
	if w.Code != 201 {
		t.Fatalf("guardar: %d %s", w.Code, w.Body)
	}
	w = httptest.NewRecorder()
	r := httptest.NewRequest(http.MethodGet, "/api/scores?routine_id=r1&judge_id=j1", nil)
	r.RemoteAddr = "127.0.0.1:1234"
	r.Host = "127.0.0.1:3000"
	h.ServeHTTP(w, r)
	if w.Code != 200 || !bytes.Contains(w.Body.Bytes(), []byte(`8.5`)) {
		t.Fatalf("recuperar: %d %s", w.Code, w.Body)
	}
	w = httptest.NewRecorder()
	r = httptest.NewRequest(http.MethodPost, "/api/scores", bytes.NewBufferString(`{"routine_id":"r1"}`))
	r.RemoteAddr = "127.0.0.1:1234"
	r.Host = "127.0.0.1:3000"
	h.ServeHTTP(w, r)
	if w.Code != 400 {
		t.Fatalf("inválido: %d", w.Code)
	}
	s.Close()
	w = httptest.NewRecorder()
	r = httptest.NewRequest(http.MethodPost, "/api/scores", bytes.NewBufferString(`{"routine_id":"r1","judge_id":"j1","scores":{"tec":8}}`))
	r.RemoteAddr = "127.0.0.1:1234"
	r.Host = "127.0.0.1:3000"
	h.ServeHTTP(w, r)
	if w.Code != 500 {
		t.Fatalf("base cerrada: %d", w.Code)
	}
}

func TestBrowserCommand(t *testing.T) {
	for _, tc := range []struct{ os, command string }{{"windows", "rundll32"}, {"linux", "xdg-open"}, {"darwin", "open"}} {
		name, args := browserCommand(tc.os, "http://127.0.0.1:3000/")
		if name != tc.command || len(args) == 0 || args[len(args)-1] != "http://127.0.0.1:3000/" {
			t.Fatalf("%s: %s %v", tc.os, name, args)
		}
	}
}

func TestStateVersionRejectsStaleWritesAndSurvivesRestart(t *testing.T) {
	path := filepath.Join(t.TempDir(), "event.db")
	s, err := openStore(path)
	if err != nil {
		t.Fatal(err)
	}
	h := handler(s)
	put := func(version, body string) *httptest.ResponseRecorder {
		w := httptest.NewRecorder()
		r := httptest.NewRequest(http.MethodPut, "/api/state", bytes.NewBufferString(body))
		r.RemoteAddr = "127.0.0.1:1234"
		r.Host = "127.0.0.1:3000"
		r.Header.Set("X-Event-Version", version)
		h.ServeHTTP(w, r)
		return w
	}
	w := put("0", `{"scores":{"j1":{"r1":{"values":{"tec":8}}}}}`)
	if w.Code != 204 || w.Header().Get("X-Event-Version") != "1" {
		t.Fatalf("primera escritura %d %s", w.Code, w.Body)
	}
	w = put("0", `{"scores":{}}`)
	if w.Code != 409 {
		t.Fatalf("versión obsoleta: %d", w.Code)
	}
	if err = s.Close(); err != nil {
		t.Fatal(err)
	}
	s, err = openStore(path)
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	h = handler(s)
	w = httptest.NewRecorder()
	r := httptest.NewRequest(http.MethodGet, "/api/state", nil)
	r.RemoteAddr = "127.0.0.1:1234"
	r.Host = "127.0.0.1:3000"
	h.ServeHTTP(w, r)
	if w.Code != 200 || w.Header().Get("X-Event-Version") != "1" || !bytes.Contains(w.Body.Bytes(), []byte(`"tec":8`)) {
		t.Fatalf("recuperación: %d %s", w.Code, w.Body)
	}
	w = put("1", `{"scores":{"j1":{"r1":{"values":{"tec":9}}}}}`)
	if w.Code != 204 {
		t.Fatalf("nueva versión: %d", w.Code)
	}
}

func TestJudgeSharedStateAndPrivacy(t *testing.T) {
	s, err := openStore(filepath.Join(t.TempDir(), "event.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	h := handler(s)
	admin := httptest.NewRequest("PUT", "/api/state", bytes.NewBufferString(`{"event":{},"categories":[],"criteria":[{"id":"tec","min":1,"max":10}],"discard":false,"judges":[{"id":"j1","code":"abc","name":"Ana"},{"id":"j2","code":"def","name":"Beto"}],"routines":[{"id":"r1"}],"scores":{"j2":{"r1":{"values":{"tec":9}}}}}`))
	admin.RemoteAddr = "127.0.0.1:1000"
	admin.Host = "127.0.0.1:3000"
	admin.Header.Set("X-Event-Version", "0")
	w := httptest.NewRecorder()
	h.ServeHTTP(w, admin)
	if w.Code != 204 {
		t.Fatal(w.Code, w.Body)
	}
	call := func(method, path, body string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(method, path, bytes.NewBufferString(body))
		r.RemoteAddr = "192.168.1.20:1000"
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w
	}
	w = call("GET", "/api/state", "")
	if w.Code != 403 {
		t.Fatal("admin expuesto", w.Code)
	}
	w = call("GET", "/api/judge/abc", "")
	if w.Code != 200 || bytes.Contains(w.Body.Bytes(), []byte(`Beto`)) || bytes.Contains(w.Body.Bytes(), []byte(`"tec":9`)) {
		t.Fatal("privacidad", w.Code, w.Body)
	}
	w = call("GET", "/api/judge/incorrecto", "")
	if w.Code != 404 {
		t.Fatal("código", w.Code)
	}
	w = call("POST", "/api/judge/abc", `{"routine_id":"r1","values":{"tec":8},"out_of_order":false}`)
	if w.Code != 204 {
		t.Fatal("guardar", w.Code, w.Body)
	}
	w = call("GET", "/api/judge/abc", "")
	if !bytes.Contains(w.Body.Bytes(), []byte(`"tec":8`)) {
		t.Fatal("lectura", w.Body)
	}
	w = call("GET", "/api/judge/def", "")
	if !bytes.Contains(w.Body.Bytes(), []byte(`"tec":9`)) || bytes.Contains(w.Body.Bytes(), []byte(`"tec":8`)) {
		t.Fatal("notas de otro juez", w.Body)
	}
	w = call("POST", "/api/judge/abc", `{"routine_id":"r1","values":{"tec":100}}`)
	if w.Code != 400 {
		t.Fatal("rango", w.Code)
	}
	w = call("GET", "/juez/abc", "")
	if w.Code != 200 || !bytes.Contains(w.Body.Bytes(), []byte(`/assets/`)) {
		t.Fatal("ruta", w.Code)
	}
}

func TestAdminRejectsForeignHost(t *testing.T) {
	s, err := openStore(filepath.Join(t.TempDir(), "event.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	h := handler(s)
	for host, want := range map[string]int{"127.0.0.1:3000": 200, "localhost:3000": 200, "[::1]:3000": 200, "sitio-malicioso.com:3000": 403} {
		r := httptest.NewRequest("GET", "/api/state", nil)
		r.RemoteAddr = "127.0.0.1:1000"
		r.Host = host
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != want {
			t.Fatalf("host %s: %d, se esperaba %d", host, w.Code, want)
		}
	}
}

func TestJudgeRejectsClosedCategoryAndDecimals(t *testing.T) {
	s, err := openStore(filepath.Join(t.TempDir(), "event.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	h := handler(s)
	admin := httptest.NewRequest("PUT", "/api/state", bytes.NewBufferString(`{"criteria":[{"id":"tec","min":1,"max":10,"decimals":true},{"id":"pres","min":1,"max":10,"decimals":false}],"judges":[{"id":"j1","code":"abc","name":"Ana"}],"routines":[{"id":"r1"},{"id":"r2","closed":true}],"scores":{}}`))
	admin.RemoteAddr = "127.0.0.1:1000"
	admin.Host = "127.0.0.1:3000"
	admin.Header.Set("X-Event-Version", "0")
	w := httptest.NewRecorder()
	h.ServeHTTP(w, admin)
	if w.Code != 204 {
		t.Fatal(w.Code, w.Body)
	}
	post := func(body string) int {
		r := httptest.NewRequest("POST", "/api/judge/abc", bytes.NewBufferString(body))
		r.RemoteAddr = "192.168.1.20:1000"
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w.Code
	}
	if c := post(`{"routine_id":"r2","values":{"tec":8,"pres":8}}`); c != 409 {
		t.Fatal("categoría cerrada aceptada", c)
	}
	if c := post(`{"routine_id":"r1","values":{"tec":8.5,"pres":7.5}}`); c != 400 {
		t.Fatal("decimal en criterio entero aceptado", c)
	}
	if c := post(`{"routine_id":"r1","values":{"tec":8.5,"pres":7}}`); c != 204 {
		t.Fatal("nota válida rechazada", c)
	}
}

func TestTabletLoadsAssetsButNotAdmin(t *testing.T) {
	s, err := openStore(filepath.Join(t.TempDir(), "event.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	h := handler(s)
	entries, err := fs.ReadDir(webFiles, "web/assets")
	if err != nil || len(entries) == 0 {
		t.Fatal("no hay archivos en web/assets: compilar el frontend (npm run build)")
	}
	for path, want := range map[string]int{"/assets/" + entries[0].Name(): 200, "/": 403, "/api/state": 403} {
		r := httptest.NewRequest("GET", path, nil)
		r.RemoteAddr = "192.168.1.20:1000"
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != want {
			t.Fatalf("tablet %s: %d, se esperaba %d", path, w.Code, want)
		}
	}
}

func TestJudgeRetiredAndMisconfiguredCriterion(t *testing.T) {
	s, err := openStore(filepath.Join(t.TempDir(), "event.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	h := handler(s)
	version := 0
	put := func(body string) {
		r := httptest.NewRequest("PUT", "/api/state", bytes.NewBufferString(body))
		r.RemoteAddr = "127.0.0.1:1000"
		r.Host = "127.0.0.1:3000"
		r.Header.Set("X-Event-Version", strconv.Itoa(version))
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != 204 {
			t.Fatal(w.Code, w.Body)
		}
		version++
	}
	post := func(code, body string) (int, string) {
		r := httptest.NewRequest("POST", "/api/judge/"+code, bytes.NewBufferString(body))
		r.RemoteAddr = "192.168.1.20:1000"
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w.Code, w.Body.String()
	}
	put(`{"criteria":[{"id":"mus","name":"Musicalidad","min":8,"max":3,"weight":1}],"judges":[{"id":"j1","code":"abc","name":"Ana"},{"id":"j2","code":"def","name":"Beto","retired":true}],"routines":[{"id":"r1"}],"scores":{}}`)
	if c, body := post("abc", `{"routine_id":"r1","values":{"mus":5}}`); c != 400 || !strings.Contains(body, "Musicalidad está mal configurado") {
		t.Fatal("criterio mal configurado sin explicación", c, body)
	}
	put(`{"criteria":[{"id":"mus","name":"Musicalidad","min":1,"max":10,"weight":1}],"judges":[{"id":"j1","code":"abc","name":"Ana"},{"id":"j2","code":"def","name":"Beto","retired":true}],"routines":[{"id":"r1"}],"scores":{}}`)
	if c, body := post("abc", `{"routine_id":"r1","values":{"mus":11}}`); c != 400 || !strings.Contains(body, "entre 1 y 10") {
		t.Fatal("nota fuera de rango sin explicación", c, body)
	}
	if c, _ := post("def", `{"routine_id":"r1","values":{"mus":5}}`); c != 404 {
		t.Fatal("juez retirado pudo calificar", c)
	}
	r := httptest.NewRequest("GET", "/api/judge/def", nil)
	r.RemoteAddr = "192.168.1.20:1000"
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Code != 404 {
		t.Fatal("juez retirado pudo abrir su planilla", w.Code)
	}
}

func TestQueuedJudgeScoreKeepsDeskScoreOnConflict(t *testing.T) {
	s, err := openStore(filepath.Join(t.TempDir(), "event.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	h := handler(s)
	r := httptest.NewRequest("PUT", "/api/state", bytes.NewBufferString(`{"criteria":[{"id":"tec","name":"Técnica","min":1,"max":10,"weight":1}],"judges":[{"id":"j1","code":"abc","name":"Ana"}],"routines":[{"id":"r1"},{"id":"r2"}],"scores":{"j1":{"r1":{"values":{"tec":5}}}}}`))
	r.RemoteAddr = "127.0.0.1:1000"
	r.Host = "127.0.0.1:3000"
	r.Header.Set("X-Event-Version", "0")
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Code != 204 {
		t.Fatal(w.Code, w.Body)
	}
	post := func(body string) int {
		r := httptest.NewRequest("POST", "/api/judge/abc", bytes.NewBufferString(body))
		r.RemoteAddr = "192.168.1.20:1000"
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w.Code
	}
	// La tablet no sabía que la mesa cargó 5 en r1: su nota pendiente no la pisa.
	if c := post(`{"routine_id":"r1","values":{"tec":9},"queued":true,"expected_values":null}`); c != 409 {
		t.Fatal("la nota pendiente pisó la de la mesa", c)
	}
	// Si la tablet conocía la nota de la mesa, la corrección pendiente se acepta.
	if c := post(`{"routine_id":"r1","values":{"tec":9},"queued":true,"expected_values":{"tec":5}}`); c != 204 {
		t.Fatal("corrección pendiente rechazada", c)
	}
	if c := post(`{"routine_id":"r2","values":{"tec":7},"queued":true,"expected_values":null}`); c != 204 {
		t.Fatal("nota pendiente nueva rechazada", c)
	}
}

func TestDeveloperLoginUsesLocalHashedFile(t *testing.T) {
	dir := t.TempDir()
	s, err := openStore(filepath.Join(dir, "event.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	h := handler(s)
	ingresar := func(cuerpo string) int {
		r := httptest.NewRequest("POST", "/api/dev-login", bytes.NewBufferString(cuerpo))
		r.RemoteAddr, r.Host = "127.0.0.1:1", "127.0.0.1:3000"
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w.Code
	}
	if c := ingresar(`{"usuario":"ana","clave":"x"}`); c != 404 {
		t.Fatal("sin archivo el menú debería estar desactivado", c)
	}
	if err := guardarCredencialDesarrollador(dir, "ana:clave secreta"); err != nil {
		t.Fatal(err)
	}
	if guardado, _ := os.ReadFile(filepath.Join(dir, archivoDesarrollador)); strings.Contains(string(guardado), "clave secreta") {
		t.Fatal("la clave quedó en texto plano")
	}
	if c := ingresar(`{"usuario":"ana","clave":"otra"}`); c != 401 {
		t.Fatal("clave incorrecta aceptada", c)
	}
	if c := ingresar(`{"usuario":" ana ","clave":"clave secreta"}`); c != 204 {
		t.Fatal("clave correcta rechazada", c)
	}
}
