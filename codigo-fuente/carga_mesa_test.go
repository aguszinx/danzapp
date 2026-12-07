package main

import (
	"bytes"
	"net/http/httptest"
	"path/filepath"
	"testing"
	"time"
)

func TestTabletBlockedWhileDeskLoadsItsScore(t *testing.T) {
	s, err := openStore(filepath.Join(t.TempDir(), "event.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	h := handler(s)
	guardar := func(desde string) {
		g := httptest.NewRequest("GET", "/api/state", nil)
		g.RemoteAddr, g.Host = "127.0.0.1:1", "127.0.0.1:3000"
		gw := httptest.NewRecorder()
		h.ServeHTTP(gw, g)
		version := gw.Header().Get("X-Event-Version")
		cuerpo := `{"event":{"cargaMesa":{"judgeId":"j1","routineId":"r1","desde":"` + desde + `"}},"criteria":[{"id":"t","name":"T","min":1,"max":10,"weight":100}],"judges":[{"id":"j1","code":"abc","name":"Ana"}],"routines":[{"id":"r1"},{"id":"r2"}],"scores":{}}`
		r := httptest.NewRequest("PUT", "/api/state", bytes.NewBufferString(cuerpo))
		r.RemoteAddr, r.Host = "127.0.0.1:1", "127.0.0.1:3000"
		r.Header.Set("X-Event-Version", version)
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != 204 {
			t.Fatal(w.Code, w.Body)
		}
	}
	nota := func(rutina string) int {
		r := httptest.NewRequest("POST", "/api/judge/abc", bytes.NewBufferString(`{"routine_id":"`+rutina+`","values":{"t":7}}`))
		r.RemoteAddr = "192.168.1.20:1"
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w.Code
	}
	guardar(time.Now().UTC().Format(time.RFC3339Nano))
	if c := nota("r1"); c != 423 {
		t.Fatal("la tablet calificó mientras la mesa cargaba su nota", c)
	}
	if c := nota("r2"); c != 204 {
		t.Fatal("otra rutina quedó bloqueada", c)
	}
	guardar(time.Now().Add(-11 * time.Minute).UTC().Format(time.RFC3339))
	if c := nota("r1"); c != 204 {
		t.Fatal("el bloqueo no venció", c)
	}
}
