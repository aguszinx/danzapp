package main

import (
	"archive/zip"
	"bytes"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestDiagnosticOnlyRecordsRealFailures(t *testing.T) {
	dir := t.TempDir()
	s, err := openStore(filepath.Join(dir, "event.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	h := handler(s)
	r := httptest.NewRequest("PUT", "/api/state", bytes.NewBufferString(`{"criteria":[{"id":"t","name":"Técnica","min":1,"max":10,"weight":90}],"judges":[{"id":"j1","code":"secreto123","name":"Ana"},{"id":"j2","code":"otro","name":"Beto"}],"routines":[{"id":"r1"}],"scores":{}}`))
	r.RemoteAddr, r.Host = "127.0.0.1:1", "127.0.0.1:3000"
	r.Header.Set("X-Event-Version", "0")
	h.ServeHTTP(httptest.NewRecorder(), r)
	// Una nota fuera de rango es un rechazo normal: no va al registro.
	r = httptest.NewRequest("POST", "/api/judge/secreto123", bytes.NewBufferString(`{"routine_id":"r1","values":{"t":50}}`))
	r.RemoteAddr = "192.168.1.20:1"
	h.ServeHTTP(httptest.NewRecorder(), r)
	// La tablet de Ana: la página falló y tiene notas trabadas estando conectada.
	r = httptest.NewRequest("POST", "/api/judge-diag/secreto123", bytes.NewBufferString(`{"dispositivo":"Android Chrome","estado":{"notasPendientes":2,"trabadoSeg":300},"eventos":[{"fecha":"hoy","tipo":"error de la página","mensaje":"TypeError: x is undefined"}]}`))
	r.RemoteAddr = "192.168.1.20:1"
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Code != 204 {
		t.Fatal("reporte de la tablet", w.Code)
	}
	registro, _ := os.ReadFile(filepath.Join(dir, archivoDiagnostico))
	if strings.Contains(string(registro), "→ 400") || strings.Contains(string(registro), "secreto123") {
		t.Fatalf("el registro tiene datos que no son fallas: %s", registro)
	}
	if !strings.Contains(string(registro), "Tablet de Ana") || !strings.Contains(string(registro), "x is undefined") {
		t.Fatalf("falta la falla de la tablet: %s", registro)
	}
	r = httptest.NewRequest("GET", "/api/diagnostico/informe", nil)
	r.RemoteAddr, r.Host = "127.0.0.1:1", "127.0.0.1:3000"
	w = httptest.NewRecorder()
	h.ServeHTTP(w, r)
	z, err := zip.NewReader(bytes.NewReader(w.Body.Bytes()), int64(w.Body.Len()))
	if err != nil {
		t.Fatal(err)
	}
	var resumen string
	for _, f := range z.File {
		if f.Name == "resumen.txt" {
			rc, _ := f.Open()
			b, _ := io.ReadAll(rc)
			resumen = string(b)
		}
	}
	if !strings.Contains(resumen, "no logra entregar 2 nota(s)") || !strings.Contains(resumen, "x is undefined") {
		t.Errorf("faltan problemas reales en el resumen:\n%s", resumen)
	}
	// Que Beto no se haya conectado no es un problema.
	if strings.Contains(resumen, "La tablet de Beto") || strings.Contains(resumen, "suman") {
		t.Errorf("el resumen tiene avisos que no son fallas:\n%s", resumen)
	}
}

func TestPanicIsRecoveredAndRecorded(t *testing.T) {
	dir := t.TempDir()
	s, err := openStore(filepath.Join(dir, "event.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	h := recuperarPanicos(s, http.HandlerFunc(func(http.ResponseWriter, *http.Request) { panic("algo se rompió") }))
	w := httptest.NewRecorder()
	h.ServeHTTP(w, httptest.NewRequest("GET", "/api/x", nil))
	registro, _ := os.ReadFile(filepath.Join(dir, archivoDiagnostico))
	if w.Code != 500 || !strings.Contains(string(registro), "algo se rompió") {
		t.Fatal("la falla no se registró", w.Code, string(registro))
	}
}

func TestVerifyEverything(t *testing.T) {
	s, err := openStore(filepath.Join(t.TempDir(), "event.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	s.db.Exec(`INSERT INTO event_state(id,data) VALUES(1,'{"criteria":[{"name":"T","min":1,"max":10,"weight":100}],"routines":[{"id":"r1"}],"judges":[{"id":"j1","name":"Ana"}]}')`)
	resultado := map[string]bool{}
	for _, c := range s.verificarTodo("192.168.1.10:3000") {
		resultado[c.Nombre] = c.OK
		if !c.OK && c.Hacer == "" {
			t.Errorf("%s falla sin decir qué hacer", c.Nombre)
		}
	}
	for _, nombre := range []string{"Base de datos", "Espacio y permiso en la carpeta", "Carpeta de audios", "Criterios de puntuación", "Rutinas cargadas"} {
		if !resultado[nombre] {
			t.Errorf("%s debería estar bien", nombre)
		}
	}
	if resultado["Tablets de los jueces"] {
		t.Error("la tablet de Ana no está conectada")
	}
}
