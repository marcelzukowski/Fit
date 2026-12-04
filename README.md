# Fit

Odżywianie. Trening. Progres.

Prywatna aplikacja PWA do przepisów, dziennika żywieniowego, treningów i pomiarów masy dla jednej osoby. Tryb demonstracyjny działa lokalnie i zawiera syntetyczne dane.

## Windows

Dwuklik w `Fit.exe` uruchamia lokalny serwer i otwiera okno bez paska adresu w Brave, Chrome lub Edge. Fit używa adresu `http://localhost:4178/Fit/` i profilu wybranej przeglądarki. Ustawienia są dostępne przy użyciu tego samego adresu i profilu. Wersję pod adresem `127.0.0.1` można otworzyć argumentem `--ipv4`. Proces uruchomiony przez Fit zamkniesz przez ikonę obok zegara.

Na Windows, po `npm ci`, uruchom `pwsh -File scripts/build-windows.ps1`, aby utworzyć jeden plik `artifacts/windows/Fit.exe`. Do jego uruchomienia wystarczy Windows z .NET Framework oraz przeglądarka.

Polecenie `pwsh -File scripts/check-windows.ps1` sprawdza HTTP, powłokę offline i scenariusze Playwright na serwerze zbudowanego pliku EXE.

## Podgląd deweloperski

```sh
npm ci
npm run dev
```

Otwórz adres z terminala ze ścieżką `/Fit/`. Do sprawdzenia wersji instalowalnej użyj `npm run build` i `npm run preview`.

- [Prywatna baza Supabase, synchronizacja i przeniesienie arkuszy](docs/supabase-cloud.md)
- [Konfiguracja poprzedniej wersji arkuszowej i OAuth](docs/google-setup.md)
- [Przygotowanie wdrożenia](docs/deployment.md)
- [Architektura i synchronizacja](docs/architecture.md)
- [Kontrakty danych](docs/data-schema.md)
- [Stan prac i weryfikacja](docs/task-ledger.md)
