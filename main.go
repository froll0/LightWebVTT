// LightWebVTT — tavolo virtuale leggero per giochi di ruolo.
// Copyright (C) 2026 gli autori di LightWebVTT.
//
// Questo programma è software libero: puoi ridistribuirlo e/o modificarlo
// secondo i termini della GNU Affero General Public License versione 3
// o successiva. Vedi il file LICENSE.
package main

import (
	"context"
	"embed"
	"flag"
	"fmt"
	"io/fs"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"strconv"
	"syscall"
	"time"
)

// version viene impostata in fase di compilazione: -ldflags "-X main.version=0.1.0"
var version = "dev"

//go:embed web
var webFS embed.FS

// moduli inclusi nel programma (es. SRD 5.2)
//
//go:embed modules
var modulesFS embed.FS

func env(key, def string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return def
}

func main() {
	addr := flag.String("addr", env("LVTT_ADDR", ":8080"), "indirizzo e porta su cui ascoltare (LVTT_ADDR)")
	data := flag.String("data", env("LVTT_DATA", "data"), "cartella in cui salvare partite e immagini (LVTT_DATA)")
	createPw := flag.String("create-password", env("LVTT_CREATE_PASSWORD", ""), "se impostata, serve per creare nuove partite (LVTT_CREATE_PASSWORD)")
	maxMB, _ := strconv.Atoi(env("LVTT_MAX_UPLOAD_MB", "25"))
	flag.IntVar(&maxMB, "max-upload-mb", maxMB, "dimensione massima di un'immagine caricata, in MB (LVTT_MAX_UPLOAD_MB)")
	storeURL := flag.String("store-url", env("LVTT_STORE_URL", DefaultStoreURL), "indice dello store dei moduli; off per nessuno (LVTT_STORE_URL)")
	showVersion := flag.Bool("version", false, "mostra la versione ed esci")
	checkModule := flag.String("check-module", "", "controlla un modulo (cartella o file .zip), stampa la sua impronta ed esci")
	flag.Parse()

	if *showVersion {
		fmt.Println("LightWebVTT", version)
		return
	}
	if *checkModule != "" {
		os.Exit(runCheckModule(*checkModule, os.Stdout))
	}

	builtin, err := fs.Sub(modulesFS, "modules")
	if err != nil {
		log.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Join(*data, "modules"), 0o755); err != nil {
		log.Fatalf("cartella dati %q: %v", *data, err)
	}
	modules := LoadModules(builtin, filepath.Join(*data, "modules"))
	for _, m := range modules.List() {
		log.Printf("modulo %s %s (%s)", m.ID, m.Version, m.License)
	}
	store, err := NewStore(*data, modules)
	if err != nil {
		log.Fatalf("cartella dati %q: %v", *data, err)
	}
	web, err := fs.Sub(webFS, "web")
	if err != nil {
		log.Fatal(err)
	}
	srv := &Server{store: store, modules: modules, catalog: NewCatalog(*storeURL), web: web, createPassword: *createPw, maxUpload: int64(maxMB) << 20}

	stop := make(chan struct{})
	saved := make(chan struct{})
	go func() { store.AutoSave(stop); close(saved) }()

	// base viene annullato allo spegnimento: chiude subito le connessioni in tempo reale
	base, cancelBase := context.WithCancel(context.Background())
	httpSrv := &http.Server{
		Addr:              *addr,
		Handler:           srv.Routes(),
		ReadHeaderTimeout: 10 * time.Second,
		BaseContext:       func(net.Listener) context.Context { return base },
	}
	ln, err := net.Listen("tcp", *addr)
	if err != nil {
		log.Fatalf("impossibile ascoltare su %s: %v", *addr, err)
	}
	log.Printf("LightWebVTT %s pronto: apri http://%s nel browser (dati in %q)", version, displayAddr(ln.Addr()), *data)

	go func() {
		sig := make(chan os.Signal, 1)
		signal.Notify(sig, os.Interrupt, syscall.SIGTERM)
		<-sig
		log.Print("arresto in corso, salvataggio delle partite…")
		store.Flush()
		cancelBase()
		ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
		defer cancel()
		httpSrv.Shutdown(ctx)
	}()

	if err := httpSrv.Serve(ln); err != nil && err != http.ErrServerClosed {
		log.Print(err)
	}
	close(stop)
	<-saved
	log.Print("partite salvate, arrivederci")
}

func displayAddr(a net.Addr) string {
	t, ok := a.(*net.TCPAddr)
	if !ok || t.IP.IsUnspecified() {
		port := 0
		if ok {
			port = t.Port
		}
		return "localhost:" + strconv.Itoa(port)
	}
	return t.String()
}
