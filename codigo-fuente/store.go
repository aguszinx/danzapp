package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	_ "modernc.org/sqlite"
	"path/filepath"
	"time"
)

// Store guarda el evento en SQLite; dir es la carpeta de la base (ahí van también los audios).
type Store struct {
	db  *sql.DB
	dir string
}
type Score struct {
	RoutineID  string             `json:"routine_id"`
	JudgeID    string             `json:"judge_id"`
	Values     map[string]float64 `json:"scores"`
	OutOfOrder bool               `json:"out_of_order"`
	UpdatedAt  string             `json:"updated_at"`
}

func openStore(path string) (*Store, error) {
	db, err := sql.Open("sqlite", path)
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(1)
	s := &Store{db: db, dir: filepath.Dir(path)}
	for _, q := range []string{
		`PRAGMA journal_mode=WAL`, `PRAGMA busy_timeout=5000`, `PRAGMA synchronous=NORMAL`,
		`CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY)`,
		`CREATE TABLE IF NOT EXISTS scores (routine_id TEXT NOT NULL, judge_id TEXT NOT NULL, values_json TEXT NOT NULL, out_of_order INTEGER NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY(routine_id, judge_id))`,
		`INSERT OR IGNORE INTO schema_migrations(version) VALUES (1)`,
		`CREATE TABLE IF NOT EXISTS event_state (id INTEGER PRIMARY KEY CHECK(id=1), data TEXT NOT NULL)`,
		`CREATE TABLE IF NOT EXISTS event_revision (id INTEGER PRIMARY KEY CHECK(id=1), version INTEGER NOT NULL)`,
		`INSERT OR IGNORE INTO event_revision(id,version) VALUES(1,0)`,
		`CREATE TABLE IF NOT EXISTS audio (routine_id TEXT NOT NULL, judge_id TEXT NOT NULL, take TEXT NOT NULL, chunks INTEGER NOT NULL, bytes INTEGER NOT NULL, seconds REAL NOT NULL, mime TEXT NOT NULL, complete INTEGER NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY(routine_id, judge_id))`,
	} {
		if _, err = db.Exec(q); err != nil {
			db.Close()
			return nil, fmt.Errorf("inicializar base: %w", err)
		}
	}
	err = crearTablasAcceso(db)
	if err == nil {
		err = crearTablaConflictos(db)
	}
	if err == nil {
		err = crearTablaDiagnostico(s)
	}
	if err != nil {
		db.Close()
		return nil, fmt.Errorf("inicializar base: %w", err)
	}
	return s, nil
}
func (s *Store) Close() error { return s.db.Close() }
func (s *Store) saveScore(ctx context.Context, score Score) error {
	if score.RoutineID == "" || score.JudgeID == "" || len(score.Values) == 0 {
		return errors.New("rutina, jurado y notas son obligatorios")
	}
	b, err := json.Marshal(score.Values)
	if err != nil {
		return err
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	_, err = tx.ExecContext(ctx, `INSERT INTO scores(routine_id,judge_id,values_json,out_of_order,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(routine_id,judge_id) DO UPDATE SET values_json=excluded.values_json,out_of_order=excluded.out_of_order,updated_at=excluded.updated_at`, score.RoutineID, score.JudgeID, string(b), score.OutOfOrder, time.Now().UTC().Format(time.RFC3339Nano))
	if err != nil {
		return err
	}
	return tx.Commit()
}
func (s *Store) getScore(ctx context.Context, routineID, judgeID string) (Score, error) {
	var score Score
	var raw string
	err := s.db.QueryRowContext(ctx, `SELECT routine_id,judge_id,values_json,out_of_order,updated_at FROM scores WHERE routine_id=? AND judge_id=?`, routineID, judgeID).Scan(&score.RoutineID, &score.JudgeID, &raw, &score.OutOfOrder, &score.UpdatedAt)
	if err != nil {
		return score, err
	}
	err = json.Unmarshal([]byte(raw), &score.Values)
	return score, err
}
