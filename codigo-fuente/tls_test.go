package main

import (
	"bytes"
	"crypto/tls"
	"crypto/x509"
	"net"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"
)

func TestCAPersistsAndSignsOnlyPrivateAddresses(t *testing.T) {
	dir := t.TempDir()
	primera, err := cargarOCrearCA(dir)
	if err != nil {
		t.Fatal(err)
	}
	segunda, err := cargarOCrearCA(dir)
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(primera.der, segunda.der) {
		t.Fatal("la CA se volvió a crear en vez de reutilizarse")
	}
	raices := x509.NewCertPool()
	raices.AddCert(segunda.cert)
	verificar := func(ip string) error {
		hoja, err := segunda.firmarHoja([]net.IP{net.ParseIP(ip)})
		if err != nil {
			return err
		}
		cert, _ := x509.ParseCertificate(hoja.Certificate[0])
		_, err = cert.Verify(x509.VerifyOptions{Roots: raices, DNSName: ip})
		return err
	}
	if err := verificar("192.168.1.10"); err != nil {
		t.Fatal("certificado de red privada rechazado:", err)
	}
	if err := verificar("8.8.8.8"); err == nil {
		t.Fatal("la CA pudo certificar una dirección pública")
	}
}

func TestCertificateIncludesNewAddressAndCADownload(t *testing.T) {
	autoridadLocal, err := cargarOCrearCA(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	cert, err := autoridadLocal.certificadoPara(&tls.ClientHelloInfo{})
	if err != nil || cert == nil {
		t.Fatal("sin certificado", err)
	}
	if !autoridadLocal.ipsOK["127.0.0.1"] {
		t.Fatal("falta 127.0.0.1 en el certificado")
	}
	anterior := ca
	ca = autoridadLocal
	defer func() { ca = anterior }()
	s, err := openStore(filepath.Join(t.TempDir(), "event.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	h := handler(s)
	for _, ruta := range []string{"/certificado/danzapp-ca.crt", "/instalar", "/prueba"} {
		r := httptest.NewRequest(http.MethodGet, ruta, nil)
		r.RemoteAddr = "192.168.1.20:5000" // una tablet de la red
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != 200 {
			t.Fatalf("%s: %d", ruta, w.Code)
		}
	}
	r := httptest.NewRequest(http.MethodGet, "/certificado/danzapp-ca.crt", nil)
	r.RemoteAddr = "192.168.1.20:5000"
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if !bytes.Equal(w.Body.Bytes(), autoridadLocal.der) {
		t.Fatal("el certificado descargado no es el de la CA")
	}
}
