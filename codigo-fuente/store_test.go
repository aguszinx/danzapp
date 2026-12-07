package main

import (
	"context"
	"database/sql"
	"errors"
	"os"
	"path/filepath"
	"testing"
)

func TestSaveScoreSurvivesReopenAndUpdate(t *testing.T) {
	path := filepath.Join(t.TempDir(), "evento.db")
	s, err := openStore(path)
	if err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	want := Score{RoutineID: "r1", JudgeID: "j1", Values: map[string]float64{"tec": 8.25}, OutOfOrder: true}
	if err = s.saveScore(ctx, want); err != nil {
		t.Fatal(err)
	}
	if err = s.Close(); err != nil {
		t.Fatal(err)
	}
	s, err = openStore(path)
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	got, err := s.getScore(ctx, "r1", "j1")
	if err != nil {
		t.Fatal(err)
	}
	if got.Values["tec"] != 8.25 || !got.OutOfOrder || got.UpdatedAt == "" {
		t.Fatalf("dato recuperado incorrecto: %+v", got)
	}
	want.Values["tec"] = 9
	if err = s.saveScore(ctx, want); err != nil {
		t.Fatal(err)
	}
	got, err = s.getScore(ctx, "r1", "j1")
	if err != nil || got.Values["tec"] != 9 {
		t.Fatalf("actualización: %+v %v", got, err)
	}
	if _, err = s.getScore(ctx, "r1", "j2"); !errors.Is(err, sql.ErrNoRows) {
		t.Fatalf("otro juez: %v", err)
	}
}
func TestInvalidScoreDoesNotPersist(t *testing.T) {
	s, err := openStore(filepath.Join(t.TempDir(), "evento.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	if err = s.saveScore(context.Background(), Score{RoutineID: "r", JudgeID: "j"}); err == nil {
		t.Fatal("aceptó puntuación vacía")
	}
	if _, err = s.getScore(context.Background(), "r", "j"); !errors.Is(err, sql.ErrNoRows) {
		t.Fatal(err)
	}
}

func TestClosedDatabaseCanBeCopied(t *testing.T) {
	dir := t.TempDir()
	original := filepath.Join(dir, "original.db")
	s, err := openStore(original)
	if err != nil {
		t.Fatal(err)
	}
	if err = s.saveScore(context.Background(), Score{RoutineID: "r", JudgeID: "j", Values: map[string]float64{"tec": 7.5}}); err != nil {
		t.Fatal(err)
	}
	if err = s.Close(); err != nil {
		t.Fatal(err)
	}
	data, err := os.ReadFile(original)
	if err != nil {
		t.Fatal(err)
	}
	copied := filepath.Join(dir, "copia.db")
	if err = os.WriteFile(copied, data, 0600); err != nil {
		t.Fatal(err)
	}
	copyStore, err := openStore(copied)
	if err != nil {
		t.Fatal(err)
	}
	defer copyStore.Close()
	got, err := copyStore.getScore(context.Background(), "r", "j")
	if err != nil || got.Values["tec"] != 7.5 {
		t.Fatalf("copia: %+v %v", got, err)
	}
}

func TestCannotOpenDatabaseInMissingDirectory(t *testing.T) {
	_, err := openStore(filepath.Join(t.TempDir(), "inexistente", "evento.db"))
	if err == nil {
		t.Fatal("se esperaba error al crear la base")
	}
}
