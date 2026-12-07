package main

// HTTPS local. Los navegadores solo dejan usar el micrófono en páginas seguras (HTTPS), y en una
// red sin Internet no hay certificados públicos. Por eso DanzApp crea su propia autoridad
// certificadora (CA), guardada en la carpeta del programa para reutilizarla en otros eventos, y con
// ella firma un certificado para las direcciones de red de esta computadora. Cada tablet instala una
// sola vez el certificado de la CA (ver /instalar).
//
// La CA solo puede firmar certificados para direcciones de redes privadas y "localhost"
// (restricción de nombres), así que aunque alguien copie su clave no sirve para suplantar sitios
// de Internet.

import (
	"crypto"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/hex"
	"encoding/pem"
	"errors"
	"fmt"
	"io"
	"log"
	"math/big"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

const (
	archivoCA      = "danzapp-ca.crt"
	archivoClaveCA = "danzapp-ca.key"
)

// redesPrivadas son las únicas direcciones para las que la CA puede firmar certificados.
var redesPrivadas = func() []*net.IPNet {
	var redes []*net.IPNet
	for _, cidr := range []string{"10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "127.0.0.0/8", "169.254.0.0/16"} {
		_, red, _ := net.ParseCIDR(cidr)
		redes = append(redes, red)
	}
	return redes
}()

type autoridad struct {
	cert  *x509.Certificate
	clave crypto.Signer
	der   []byte

	mu    sync.Mutex
	hoja  *tls.Certificate
	ipsOK map[string]bool
}

func numeroDeSerie() (*big.Int, error) {
	return rand.Int(rand.Reader, new(big.Int).Lsh(big.NewInt(1), 120))
}

// cargarOCrearCA lee la CA de la carpeta o la crea la primera vez.
func cargarOCrearCA(dir string) (*autoridad, error) {
	rutaCert, rutaClave := filepath.Join(dir, archivoCA), filepath.Join(dir, archivoClaveCA)
	certPEM, errCert := os.ReadFile(rutaCert)
	clavePEM, errClave := os.ReadFile(rutaClave)
	if errCert == nil && errClave == nil {
		bloqueCert, _ := pem.Decode(certPEM)
		bloqueClave, _ := pem.Decode(clavePEM)
		if bloqueCert == nil || bloqueClave == nil {
			return nil, errors.New("certificado de DanzApp dañado: borrá " + archivoCA + " y " + archivoClaveCA)
		}
		cert, err := x509.ParseCertificate(bloqueCert.Bytes)
		if err != nil {
			return nil, err
		}
		clave, err := x509.ParsePKCS8PrivateKey(bloqueClave.Bytes)
		if err != nil {
			return nil, err
		}
		firmante, ok := clave.(crypto.Signer)
		if !ok {
			return nil, errors.New("clave de la CA no válida")
		}
		return &autoridad{cert: cert, clave: firmante, der: cert.Raw}, nil
	}
	clave, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		return nil, err
	}
	serie, err := numeroDeSerie()
	if err != nil {
		return nil, err
	}
	equipo, _ := os.Hostname()
	plantilla := &x509.Certificate{
		SerialNumber:                serie,
		Subject:                     pkix.Name{CommonName: "DanzApp CA local (" + equipo + ")", Organization: []string{"DanzApp"}},
		NotBefore:                   time.Now().Add(-time.Hour),
		NotAfter:                    time.Now().AddDate(10, 0, 0),
		IsCA:                        true,
		BasicConstraintsValid:       true,
		MaxPathLenZero:              true,
		KeyUsage:                    x509.KeyUsageCertSign | x509.KeyUsageCRLSign,
		PermittedDNSDomainsCritical: true,
		PermittedDNSDomains:         []string{"localhost"},
		PermittedIPRanges:           redesPrivadas,
	}
	der, err := x509.CreateCertificate(rand.Reader, plantilla, plantilla, &clave.PublicKey, clave)
	if err != nil {
		return nil, err
	}
	claveDER, err := x509.MarshalPKCS8PrivateKey(clave)
	if err != nil {
		return nil, err
	}
	if err := os.WriteFile(rutaClave, pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: claveDER}), 0o600); err != nil {
		return nil, fmt.Errorf("no se pudo guardar la clave del certificado: %w", err)
	}
	if err := os.WriteFile(rutaCert, pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: der}), 0o644); err != nil {
		return nil, fmt.Errorf("no se pudo guardar el certificado: %w", err)
	}
	cert, err := x509.ParseCertificate(der)
	if err != nil {
		return nil, err
	}
	return &autoridad{cert: cert, clave: clave, der: der}, nil
}

// ipsLocales devuelve las direcciones IPv4 privadas de esta computadora, más 127.0.0.1.
func ipsLocales() []net.IP {
	ips := []net.IP{net.IPv4(127, 0, 0, 1)}
	direcciones, _ := net.InterfaceAddrs()
	for _, d := range direcciones {
		if red, ok := d.(*net.IPNet); ok {
			if ip := red.IP.To4(); ip != nil && !ip.IsLoopback() && esPrivada(ip) {
				ips = append(ips, ip)
			}
		}
	}
	return ips
}

func esPrivada(ip net.IP) bool {
	for _, red := range redesPrivadas {
		if red.Contains(ip) {
			return true
		}
	}
	return false
}

// firmarHoja crea el certificado del servidor para esas direcciones.
func (a *autoridad) firmarHoja(ips []net.IP) (*tls.Certificate, error) {
	clave, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		return nil, err
	}
	serie, err := numeroDeSerie()
	if err != nil {
		return nil, err
	}
	plantilla := &x509.Certificate{
		SerialNumber: serie,
		Subject:      pkix.Name{CommonName: "DanzApp"},
		NotBefore:    time.Now().Add(-time.Hour),
		NotAfter:     time.Now().AddDate(0, 0, 397), // los navegadores rechazan certificados de más de 398 días
		KeyUsage:     x509.KeyUsageDigitalSignature | x509.KeyUsageKeyEncipherment,
		ExtKeyUsage:  []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth},
		DNSNames:     []string{"localhost"},
		IPAddresses:  ips,
	}
	der, err := x509.CreateCertificate(rand.Reader, plantilla, a.cert, &clave.PublicKey, a.clave)
	if err != nil {
		return nil, err
	}
	return &tls.Certificate{Certificate: [][]byte{der, a.der}, PrivateKey: clave}, nil
}

// certificadoPara entrega el certificado del servidor; si la computadora cambió de red y la
// dirección no estaba incluida, firma uno nuevo que la incluya.
func (a *autoridad) certificadoPara(hola *tls.ClientHelloInfo) (*tls.Certificate, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	pedida := ""
	if hola != nil && hola.Conn != nil {
		if tcp, ok := hola.Conn.LocalAddr().(*net.TCPAddr); ok && tcp.IP.To4() != nil {
			pedida = tcp.IP.To4().String()
		}
	}
	if a.hoja != nil && (pedida == "" || a.ipsOK[pedida]) {
		return a.hoja, nil
	}
	ips := ipsLocales()
	if ip := net.ParseIP(pedida); ip != nil && esPrivada(ip) {
		ips = append(ips, ip)
	}
	hoja, err := a.firmarHoja(ips)
	if err != nil {
		return nil, err
	}
	a.hoja = hoja
	a.ipsOK = map[string]bool{}
	for _, ip := range ips {
		a.ipsOK[ip.String()] = true
	}
	return hoja, nil
}

func (a *autoridad) configTLS() *tls.Config {
	return &tls.Config{GetCertificate: a.certificadoPara, MinVersion: tls.VersionTLS12}
}

// huellaCA es el SHA-256 del certificado, para comparar a ojo en cada dispositivo.
func huellaCA(der []byte) string {
	suma := sha256.Sum256(der)
	texto := strings.ToUpper(hex.EncodeToString(suma[:]))
	var grupos []string
	for i := 0; i < 16; i += 4 { // los primeros 8 bytes alcanzan para reconocerlo
		grupos = append(grupos, texto[i:i+4])
	}
	return strings.Join(grupos, " ")
}

// iniciarHTTPS prepara la CA (en la carpeta del programa) y atiende HTTPS en segundo plano.
// Si algo falla, avisa y DanzApp sigue funcionando por HTTP (sin grabación desde las tablets).
func iniciarHTTPS(direccion, carpeta, puertoHTTP string, h http.Handler) {
	autoridadLocal, err := cargarOCrearCA(carpeta)
	if err != nil {
		fmt.Printf("HTTPS no disponible (%v). Las tablets no van a poder grabar audio.\n", err)
		return
	}
	escucha, err := net.Listen("tcp", direccion)
	if err != nil {
		fmt.Printf("HTTPS no disponible: %v\n", err)
		return
	}
	ca = autoridadLocal
	if _, puerto, err := net.SplitHostPort(escucha.Addr().String()); err == nil {
		puertoHTTPS = puerto
	}
	asistente := "http://<IP de esta computadora>:" + puertoHTTP + "/instalar"
	if lan := lanHost("x:" + puertoHTTP); lan != "" {
		asistente = "http://" + lan + "/instalar"
	}
	fmt.Printf("HTTPS listo en el puerto %s. Para preparar las tablets abrí en cada una: %s\n", puertoHTTPS, asistente)
	go func() {
		servidor := &http.Server{Handler: h, TLSConfig: ca.configTLS(), ErrorLog: log.New(io.Discard, "", 0)}
		if err := servidor.ServeTLS(escucha, "", ""); err != nil {
			fmt.Printf("HTTPS detenido: %v\n", err)
		}
	}()
}
