package main

import (
	"bytes"
	"encoding/json"
	"net/http/httptest"
	"path/filepath"
	"testing"
)

func TestConflictIsKeptAndDeskCanChooseTabletScore(t *testing.T) {
	s, err := openStore(filepath.Join(t.TempDir(), "event.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	h := handler(s)
	local := func(metodo, ruta, cuerpo string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(metodo, ruta, bytes.NewBufferString(cuerpo))
		r.RemoteAddr, r.Host = "127.0.0.1:1", "127.0.0.1:3000"
		r.Header.Set("X-Event-Version", "0")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w
	}
	local("PUT", "/api/state", `{"criteria":[{"id":"t","name":"Técnica","min":1,"max":10,"weight":100}],"judges":[{"id":"j1","code":"abc","name":"Ana"}],"routines":[{"id":"r1","order":1,"competitor":"Sol"}],"scores":{"j1":{"r1":{"values":{"t":5}}}}}`)
	r := httptest.NewRequest("POST", "/api/judge/abc", bytes.NewBufferString(`{"routine_id":"r1","values":{"t":9},"queued":true,"expected_values":null}`))
	r.RemoteAddr = "192.168.1.20:1000"
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Code != 409 {
		t.Fatal("la nota pendiente pisó la de la mesa", w.Code)
	}
	var lista []conflicto
	json.Unmarshal(local("GET", "/api/conflictos", "").Body.Bytes(), &lista)
	if len(lista) != 1 || lista[0].Values["t"] != 9 {
		t.Fatal("no quedó registrado el conflicto", lista)
	}
	if w := local("POST", "/api/conflictos/"+itoa(lista[0].ID), `{"elegir":"tablet"}`); w.Code != 200 {
		t.Fatal(w.Code, w.Body)
	}
	var estado struct {
		Scores map[string]map[string]struct {
			Values map[string]float64 `json:"values"`
		} `json:"scores"`
	}
	json.Unmarshal(local("GET", "/api/state", "").Body.Bytes(), &estado)
	if estado.Scores["j1"]["r1"].Values["t"] != 9 {
		t.Fatal("no se aplicó la nota elegida", estado.Scores)
	}
	json.Unmarshal(local("GET", "/api/conflictos", "").Body.Bytes(), &lista)
	if len(lista) != 0 {
		t.Fatal("el conflicto sigue pendiente")
	}
}

func itoa(n int64) string { b, _ := json.Marshal(n); return string(b) }
