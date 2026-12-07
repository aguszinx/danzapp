package main

// Notas en conflicto: una nota guardada en la tablet sin conexión llega después de que la mesa
// cargó otra para la misma rutina y juez. Se conserva la de la mesa, y la de la tablet queda acá
// para que la mesa compare las dos y elija cuál vale.

import (
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"
)

func crearTablaConflictos(db *sql.DB) error {
	_, err := db.Exec(`CREATE TABLE IF NOT EXISTS conflictos (id INTEGER PRIMARY KEY AUTOINCREMENT, routine_id TEXT NOT NULL, judge_id TEXT NOT NULL, values_json TEXT NOT NULL, fecha TEXT NOT NULL, resuelto TEXT NOT NULL DEFAULT '')`)
	return err
}

type conflicto struct {
	ID        int64              `json:"id"`
	RoutineID string             `json:"routine_id"`
	JudgeID   string             `json:"judge_id"`
	Values    map[string]float64 `json:"values"`
	Fecha     string             `json:"fecha"`
}

// guardarConflicto se llama dentro de la transacción de la nota rechazada.
func guardarConflicto(tx *sql.Tx, rutina, juez string, valores map[string]float64) error {
	datos, _ := json.Marshal(valores)
	// Si ya había uno sin resolver para la misma rutina y juez, se reemplaza por el más nuevo.
	if _, err := tx.Exec(`DELETE FROM conflictos WHERE routine_id=? AND judge_id=? AND resuelto=''`, rutina, juez); err != nil {
		return err
	}
	_, err := tx.Exec(`INSERT INTO conflictos(routine_id,judge_id,values_json,fecha) VALUES(?,?,?,?)`, rutina, juez, string(datos), time.Now().UTC().Format(time.RFC3339))
	return err
}

// resolverConflicto aplica la elección de la mesa ("tablet" o "mesa").
func (s *Store) resolverConflicto(id int64, eleccion string) error {
	if eleccion != "tablet" && eleccion != "mesa" {
		return errors.New("elección inválida")
	}
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var c conflicto
	var valores string
	err = tx.QueryRow(`SELECT routine_id,judge_id,values_json FROM conflictos WHERE id=? AND resuelto=''`, id).Scan(&c.RoutineID, &c.JudgeID, &valores)
	if errors.Is(err, sql.ErrNoRows) {
		return errors.New("el conflicto ya se resolvió")
	}
	if err != nil {
		return err
	}
	var raw string
	if err := tx.QueryRow(`SELECT data FROM event_state WHERE id=1`).Scan(&raw); err != nil {
		return err
	}
	var datos map[string]json.RawMessage
	json.Unmarshal([]byte(raw), &datos)
	if eleccion == "tablet" {
		var scores map[string]map[string]map[string]any
		json.Unmarshal(datos["scores"], &scores)
		if scores == nil {
			scores = map[string]map[string]map[string]any{}
		}
		if scores[c.JudgeID] == nil {
			scores[c.JudgeID] = map[string]map[string]any{}
		}
		var v map[string]float64
		json.Unmarshal([]byte(valores), &v)
		nota := scores[c.JudgeID][c.RoutineID]
		if nota == nil {
			nota = map[string]any{"comment": ""}
		}
		nota["values"] = v
		scores[c.JudgeID][c.RoutineID] = nota
		datos["scores"], _ = json.Marshal(scores)
		nuevo, _ := json.Marshal(datos)
		if _, err := tx.Exec(`UPDATE event_state SET data=? WHERE id=1`, string(nuevo)); err != nil {
			return err
		}
		if _, err := tx.Exec(`UPDATE event_revision SET version=version+1 WHERE id=1`); err != nil {
			return err
		}
	}
	if _, err := tx.Exec(`UPDATE conflictos SET resuelto=? WHERE id=?`, eleccion, id); err != nil {
		return err
	}
	return tx.Commit()
}

func rutasConflictos(s *Store, mux *http.ServeMux) {
	mux.HandleFunc("/api/conflictos", func(w http.ResponseWriter, r *http.Request) {
		filas, err := s.db.Query(`SELECT id,routine_id,judge_id,values_json,fecha FROM conflictos WHERE resuelto='' ORDER BY id`)
		if err != nil {
			http.Error(w, "error de lectura", 500)
			return
		}
		defer filas.Close()
		lista := []conflicto{}
		for filas.Next() {
			var c conflicto
			var valores string
			if filas.Scan(&c.ID, &c.RoutineID, &c.JudgeID, &valores, &c.Fecha) == nil {
				json.Unmarshal([]byte(valores), &c.Values)
				lista = append(lista, c)
			}
		}
		responderJSON(w, 200, lista)
	})
	mux.HandleFunc("/api/conflictos/", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, "método no permitido", 405)
			return
		}
		id, err := strconv.ParseInt(strings.TrimPrefix(r.URL.Path, "/api/conflictos/"), 10, 64)
		if err != nil {
			http.Error(w, "conflicto inválido", 400)
			return
		}
		var pedido struct {
			Elegir string `json:"elegir"`
		}
		json.NewDecoder(http.MaxBytesReader(w, r.Body, 1024)).Decode(&pedido)
		if err := s.resolverConflicto(id, pedido.Elegir); err != nil {
			responderJSON(w, 400, map[string]string{"error": err.Error()})
			return
		}
		responderJSON(w, 200, map[string]bool{"ok": true})
	})
}
