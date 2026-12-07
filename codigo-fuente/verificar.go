package main

// «Verificar todo»: chequeo antes del evento. Prueba lo que puede fallar el día de la competencia
// (base, disco, audios, HTTPS, red, configuración, tablets) y dice qué hacer con cada problema.

import (
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"time"
)

type chequeo struct {
	Nombre  string `json:"nombre"`
	OK      bool   `json:"ok"`
	Detalle string `json:"detalle"`
	Hacer   string `json:"hacer,omitempty"`
}

func (s *Store) verificarTodo(hostLAN string) []chequeo {
	var lista []chequeo
	agregar := func(nombre string, ok bool, detalle, hacer string) {
		c := chequeo{Nombre: nombre, OK: ok, Detalle: detalle}
		if !ok {
			c.Hacer = hacer
		}
		lista = append(lista, c)
	}

	// Base de datos: integridad y escritura.
	var integridad string
	s.db.QueryRow(`PRAGMA quick_check`).Scan(&integridad)
	_, errEscritura := s.db.Exec(`CREATE TABLE IF NOT EXISTS verificacion (id INTEGER PRIMARY KEY, fecha TEXT); INSERT OR REPLACE INTO verificacion(id,fecha) VALUES(1,datetime('now'))`)
	agregar("Base de datos", integridad == "ok" && errEscritura == nil,
		map[bool]string{true: "Se puede leer y guardar.", false: fmt.Sprintf("Integridad: %s · escritura: %v", integridad, errEscritura)}[integridad == "ok" && errEscritura == nil],
		"Cerrá DanzApp, hacé una copia de la carpeta y abrilo de nuevo desde una carpeta del disco (no desde un pendrive de solo lectura).")

	// Disco: escribir 5 MB de prueba en la carpeta del programa.
	prueba := filepath.Join(s.dir, ".verificacion-disco")
	errDisco := os.WriteFile(prueba, make([]byte, 5<<20), 0o644)
	os.Remove(prueba)
	agregar("Espacio y permiso en la carpeta", errDisco == nil, map[bool]string{true: "Se pudieron escribir 5 MB de prueba.", false: fmt.Sprint(errDisco)}[errDisco == nil],
		"Liberá espacio en el disco o mové la carpeta de DanzApp a otro lugar con permiso de escritura.")

	// Audios.
	carpetaAudios := filepath.Join(s.dir, "audios")
	errAudios := os.MkdirAll(carpetaAudios, 0o755)
	if errAudios == nil {
		archivo := filepath.Join(carpetaAudios, ".prueba")
		errAudios = os.WriteFile(archivo, []byte("ok"), 0o644)
		os.Remove(archivo)
	}
	agregar("Carpeta de audios", errAudios == nil, map[bool]string{true: "Se pueden guardar devoluciones de voz.", false: fmt.Sprint(errAudios)}[errAudios == nil],
		"Revisá los permisos de la carpeta «audios» dentro de la carpeta de DanzApp.")

	// HTTPS y certificado.
	switch {
	case ca == nil:
		agregar("HTTPS para grabar audio", false, "No está activo.", "Revisá el mensaje al abrir DanzApp: puede que el puerto 3443 esté ocupado. Sin HTTPS las tablets califican pero no graban.")
	case time.Until(ca.cert.NotAfter) < 30*24*time.Hour:
		agregar("HTTPS para grabar audio", false, "El certificado vence el "+ca.cert.NotAfter.Format("02/01/2006")+".", "Borrá danzapp-ca.crt y danzapp-ca.key, abrí DanzApp y volvé a instalar el certificado en las tablets.")
	default:
		agregar("HTTPS para grabar audio", true, "Activo; el certificado vence el "+ca.cert.NotAfter.Format("02/01/2006")+".", "")
	}

	// Red.
	agregar("Dirección en la red local", hostLAN != "", map[bool]string{true: "Las tablets entran por " + hostLAN + ".", false: "No se detectó ninguna red."}[hostLAN != ""],
		"Conectá esta computadora al Wi-Fi del evento (o al router) y volvé a verificar.")

	var raw string
	s.db.QueryRow("SELECT data FROM event_state WHERE id=1").Scan(&raw)
	var datos map[string]json.RawMessage
	json.Unmarshal([]byte(raw), &datos)

	// Criterios.
	var criterios []struct {
		Name             string
		Min, Max, Weight float64
	}
	json.Unmarshal(datos["criteria"], &criterios)
	malos, suma := "", 0.0
	for _, c := range criterios {
		suma += c.Weight
		if c.Max <= c.Min || c.Weight <= 0 {
			malos += " " + c.Name
		}
	}
	criteriosOK := len(criterios) > 0 && malos == "" && suma > 99.99 && suma < 100.01
	detalle := fmt.Sprintf("%d criterios, los pesos suman %.2f %%.", len(criterios), suma)
	if malos != "" {
		detalle = "Mal configurados:" + malos + "."
	}
	agregar("Criterios de puntuación", criteriosOK, detalle, "En Configuración / Admin corregí mínimo, máximo o peso y tocá «Ajustar a 100 % en proporción» si hace falta.")

	// Rutinas.
	var rutinas []json.RawMessage
	json.Unmarshal(datos["routines"], &rutinas)
	agregar("Rutinas cargadas", len(rutinas) > 0, fmt.Sprintf("%d rutinas.", len(rutinas)), "Cargalas en Rutinas o importalas desde Excel.")

	// Jueces y tablets conectadas.
	tablets := s.estadoTablets(datos)
	activos, conectados, faltan := 0, 0, ""
	for _, t := range tablets {
		if t.Retirado {
			continue
		}
		activos++
		if t.HaceSeg >= 0 && t.HaceSeg <= 15 {
			conectados++
		} else {
			faltan += " " + t.Juez + ","
		}
	}
	if activos == 0 {
		agregar("Jueces", false, "No hay jueces cargados.", "Agregalos en Configuración / Admin → Jueces.")
	} else {
		detalle := fmt.Sprintf("%d de %d tablets conectadas ahora.", conectados, activos)
		if faltan != "" {
			detalle += " Sin conectar:" + faltan[:len(faltan)-1] + "."
		}
		agregar("Tablets de los jueces", conectados == activos, detalle, "Abrí el enlace o QR de cada juez en su tablet y dejá la página abierta.")
	}

	// Conflictos.
	var conflictos int
	s.db.QueryRow(`SELECT COUNT(*) FROM conflictos WHERE resuelto=''`).Scan(&conflictos)
	agregar("Notas en conflicto", conflictos == 0, fmt.Sprintf("%d sin resolver.", conflictos), "En el Organizador, compará cada una y elegí cuál vale.")
	return lista
}

func rutasVerificar(s *Store, mux *http.ServeMux) {
	mux.HandleFunc("/api/diagnostico/verificar", func(w http.ResponseWriter, r *http.Request) {
		responderJSON(w, 200, s.verificarTodo(lanHost(r.Host)))
	})
}
