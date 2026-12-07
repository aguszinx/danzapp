package main

// Menú de desarrollador. El usuario y la clave no están en el código: se guardan en
// desarrollador.json, en la carpeta del programa (no se sube al repositorio), con la clave como
// hash SHA-256 con sal. Para crearlo o cambiarlo:
//
//	./danzapp-linux -clave-desarrollador usuario:clave
//
// Si el archivo no existe, el menú de desarrollador queda desactivado.

import (
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"
)

const archivoDesarrollador = "desarrollador.json"

type credencialDesarrollador struct {
	Usuario string `json:"usuario"`
	Sal     string `json:"sal"`
	Hash    string `json:"hash_sha256"`
}

func hashClave(sal, clave string) string {
	suma := sha256.Sum256([]byte(sal + ":" + clave))
	return hex.EncodeToString(suma[:])
}

// guardarCredencialDesarrollador crea desarrollador.json a partir de "usuario:clave".
func guardarCredencialDesarrollador(carpeta, usuarioYClave string) error {
	usuario, clave, ok := strings.Cut(usuarioYClave, ":")
	if !ok || strings.TrimSpace(usuario) == "" || clave == "" {
		return errors.New(`usá el formato usuario:clave`)
	}
	bytesSal := make([]byte, 16)
	if _, err := rand.Read(bytesSal); err != nil {
		return err
	}
	sal := hex.EncodeToString(bytesSal)
	datos, _ := json.MarshalIndent(credencialDesarrollador{Usuario: strings.TrimSpace(usuario), Sal: sal, Hash: hashClave(sal, clave)}, "", "  ")
	return os.WriteFile(filepath.Join(carpeta, archivoDesarrollador), datos, 0o600)
}

// ingresoDesarrollador: POST /api/dev-login {"usuario","clave"} (solo desde esta computadora).
func ingresoDesarrollador(carpeta string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, "método no permitido", 405)
			return
		}
		contenido, err := os.ReadFile(filepath.Join(carpeta, archivoDesarrollador))
		var guardada credencialDesarrollador
		if err != nil || json.Unmarshal(contenido, &guardada) != nil || guardada.Hash == "" {
			http.Error(w, "El menú de desarrollador está desactivado en esta computadora.", 404)
			return
		}
		var pedido struct {
			Usuario string `json:"usuario"`
			Clave   string `json:"clave"`
		}
		if json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&pedido) != nil {
			http.Error(w, "datos inválidos", 400)
			return
		}
		usuarioOK := subtle.ConstantTimeCompare([]byte(strings.TrimSpace(pedido.Usuario)), []byte(guardada.Usuario)) == 1
		claveOK := subtle.ConstantTimeCompare([]byte(hashClave(guardada.Sal, pedido.Clave)), []byte(guardada.Hash)) == 1
		if !usuarioOK || !claveOK {
			time.Sleep(500 * time.Millisecond) // frena intentos repetidos
			http.Error(w, "Datos incorrectos", 401)
			return
		}
		w.WriteHeader(204)
	}
}
