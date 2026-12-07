package main

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

func TestAudioChunksAppendInOrderAndReplaceOnNewTake(t *testing.T) {
	dir := t.TempDir()
	s, err := openStore(filepath.Join(dir, "event.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	h := handler(s)
	put := httptest.NewRequest("PUT", "/api/state", bytes.NewBufferString(`{"judges":[{"id":"j1","code":"abc","name":"Ana Paz"}],"routines":[{"id":"r1","order":4,"competitor":"Sol","choreo":"Luna","academy":"Ritmo"}],"criteria":[],"scores":{}}`))
	put.RemoteAddr, put.Host = "127.0.0.1:1", "127.0.0.1:3000"
	put.Header.Set("X-Event-Version", "0")
	w := httptest.NewRecorder()
	h.ServeHTTP(w, put)
	if w.Code != 204 {
		t.Fatal(w.Code, w.Body)
	}
	subir := func(take string, seq int, final string, datos string) (int, map[string]any) {
		url := "/api/judge-audio/abc?routine=r1&take=" + take + "&seq=" + string(rune('0'+seq)) + "&final=" + final + "&seconds=7&mime=audio/webm"
		r := httptest.NewRequest("POST", url, strings.NewReader(datos))
		r.RemoteAddr = "192.168.1.20:5000"
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		var cuerpo map[string]any
		json.Unmarshal(w.Body.Bytes(), &cuerpo)
		return w.Code, cuerpo
	}
	if c, _ := subir("t1", 0, "0", "AAA"); c != 200 {
		t.Fatal("primer fragmento", c)
	}
	if c, _ := subir("t1", 0, "0", "AAA"); c != 200 { // reintento: no se duplica
		t.Fatal("reintento", c)
	}
	if c, cuerpo := subir("t1", 2, "0", "CCC"); c != 409 || cuerpo["expected"] != float64(1) {
		t.Fatal("hueco aceptado", c, cuerpo)
	}
	if c, cuerpo := subir("t1", 1, "1", "BBB"); c != 200 || cuerpo["complete"] != true {
		t.Fatal("último fragmento", c, cuerpo)
	}
	ruta := filepath.Join(dir, "audios", "r1", "j1.webm")
	if datos, _ := os.ReadFile(ruta); string(datos) != "AAABBB" {
		t.Fatalf("archivo: %q", datos)
	}
	// Una toma nueva reemplaza la anterior.
	if c, _ := subir("t2", 1, "0", "X"); c != 409 {
		t.Fatal("toma nueva sin empezar de cero", c)
	}
	if c, _ := subir("t2", 0, "1", "NUEVO"); c != 200 {
		t.Fatal("toma nueva", c)
	}
	if datos, _ := os.ReadFile(ruta); string(datos) != "NUEVO" {
		t.Fatalf("no se reemplazó: %q", datos)
	}
	// Un juez desconocido no puede subir.
	r := httptest.NewRequest("POST", "/api/judge-audio/nada?routine=r1&take=t&seq=0", strings.NewReader("x"))
	r.RemoteAddr = "192.168.1.20:5000"
	w = httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Code != 404 {
		t.Fatal("juez desconocido", w.Code)
	}
	// La tablet no puede listar ni descargar audios; la mesa sí.
	r = httptest.NewRequest("GET", "/api/audio", nil)
	r.RemoteAddr = "192.168.1.20:5000"
	w = httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Code != 403 {
		t.Fatal("tablet listó audios", w.Code)
	}
	// Un archivo que no se puede convertir a MP3 se entrega igual, en su formato original.
	r = httptest.NewRequest("GET", "/api/export/audios.zip", nil)
	r.RemoteAddr, r.Host = "127.0.0.1:1", "127.0.0.1:3000"
	w = httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Code != http.StatusOK || !strings.Contains(w.Body.String(), "Juez_Ana Paz.webm") {
		t.Fatalf("debería entregar el original: %d", w.Code)
	}
	r = httptest.NewRequest("GET", "/api/audio/file?routine=r1&judge=j1", nil)
	r.RemoteAddr, r.Host = "127.0.0.1:1", "127.0.0.1:3000"
	w = httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Code != http.StatusOK || w.Body.String() != "NUEVO" || w.Header().Get("Content-Type") != "audio/webm" {
		t.Fatal("descarga", w.Code, w.Header())
	}
}

func TestExportaAudioMP3(t *testing.T) {
	ffmpeg, err := exec.LookPath("ffmpeg")
	if err != nil {
		t.Skip("FFmpeg no disponible")
	}
	dir := t.TempDir()
	s, err := openStore(filepath.Join(dir, "evento.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	_, err = s.db.Exec(`INSERT INTO event_state (id,data) VALUES (1,?)`, `{"judges":[{"id":"j1","name":"Ana"}],"routines":[{"id":"r1","order":1,"competitor":"Sol","academy":"Ritmo"}]}`)
	if err != nil {
		t.Fatal(err)
	}
	ruta := s.rutaAudio("r1", "j1", "audio/webm")
	if err := os.MkdirAll(filepath.Dir(ruta), 0755); err != nil {
		t.Fatal(err)
	}
	if salida, err := exec.Command(ffmpeg, "-v", "error", "-f", "lavfi", "-i", "sine=frequency=440:duration=0.2", "-c:a", "libopus", ruta).CombinedOutput(); err != nil {
		t.Fatalf("crear audio: %v %s", err, salida)
	}
	datos, err := os.ReadFile(ruta)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.guardarFragmento("r1", "j1", "t1", 0, true, 0.2, "audio/webm", datos); err != nil {
		t.Fatal(err)
	}
	var salida bytes.Buffer
	if err := zipAudios(s, &salida); err != nil {
		t.Fatal(err)
	}
	archivo, err := zip.NewReader(bytes.NewReader(salida.Bytes()), int64(salida.Len()))
	if err != nil || len(archivo.File) != 1 {
		t.Fatalf("ZIP: %v", err)
	}
	if archivo.File[0].Name != "audios/Ritmo/001_Sol/Juez_Ana.mp3" {
		t.Fatal(archivo.File[0].Name)
	}
	entrada, err := archivo.File[0].Open()
	if err != nil {
		t.Fatal(err)
	}
	defer entrada.Close()
	mp3, err := io.ReadAll(entrada)
	if err != nil {
		t.Fatal(err)
	}
	validar := exec.Command(ffmpeg, "-v", "error", "-f", "mp3", "-i", "pipe:0", "-f", "null", "-")
	validar.Stdin = bytes.NewReader(mp3)
	if detalle, err := validar.CombinedOutput(); err != nil {
		t.Fatalf("MP3 inválido: %v %s", err, detalle)
	}
}

func TestSinFFmpegEntregaLosOriginales(t *testing.T) {
	anterior := buscarConversor
	buscarConversor = func() string { return "" }
	defer func() { buscarConversor = anterior }()
	s, err := openStore(filepath.Join(t.TempDir(), "evento.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	s.db.Exec(`INSERT INTO event_state (id,data) VALUES (1,?)`, `{"judges":[{"id":"j1","name":"Ana"}],"routines":[{"id":"r1","order":1,"competitor":"Sol","academy":"Ritmo"}]}`)
	if _, err := s.guardarFragmento("r1", "j1", "t1", 0, true, 2, "audio/webm", []byte("ORIGINAL")); err != nil {
		t.Fatal(err)
	}
	var salida bytes.Buffer
	if err := zipAudios(s, &salida); err != nil {
		t.Fatal("sin FFmpeg no debería fallar:", err)
	}
	z, _ := zip.NewReader(bytes.NewReader(salida.Bytes()), int64(salida.Len()))
	nombres := map[string]string{}
	for _, f := range z.File {
		rc, _ := f.Open()
		b, _ := io.ReadAll(rc)
		nombres[f.Name] = string(b)
	}
	if nombres["audios/Ritmo/001_Sol/Juez_Ana.webm"] != "ORIGINAL" {
		t.Fatal("no entregó el original", nombres)
	}
	if !strings.Contains(nombres["LEEME - formato de audios.txt"], "FFmpeg no está") {
		t.Fatal("falta la explicación", nombres)
	}
}
