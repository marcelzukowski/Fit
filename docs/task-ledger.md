# Stan prac Fit

Aktualizuj po zweryfikowanych etapach. Artefakty demonstracyjne i logi są lokalne. Rejestr produkcyjny nie należy do repozytorium.

| Etap | Zależności | Wykonanie | Status | Kryterium akceptacji i weryfikacja |
| --- | --- | --- | --- | --- |
| fit-foundation | — | Dispatcher | DONE | Pusty klon istniejącego repozytorium, role, walidacja OpenSpec i TOML, odczyt arkuszy i 15 nowych edytowalnych widoków Figma. |
| figma-file-title | foundation | Dispatcher | BLOCKED | Plansze i widoczny branding noszą nazwę Fit. Zapisane uprawnienie przeglądarki blokuje dostęp do `figma.com` potrzebny do zmiany tytułu pliku. |
| google-data | foundation | Dispatcher, Integration | DONE | Rozdzielone role, testowy OAuth, odczyt kontrolny i ponowienie zapisu po 503 w Playwright. |
| recipe-book | google-data | Dispatcher | DONE | Katalog, porcje, gotowanie i utrwalona lista zakupów przeszły Playwright. |
| nutrition-diary | google-data, book | Developer, Dispatcher | DONE | Snapshoty, cele, wpisy i szablony zweryfikowane w Vitest i Playwright. |
| workout-tracking | google-data | Integration, UI Developer, Dispatcher | DONE | Ręczne zakończenie, jedna sesja dziennie, odmierzanie serii oraz zamiennik w testach syntetycznych. |
| training-management | workout-tracking | UI Developer, Dispatcher | DONE | Zachowanie identyfikatorów, formuł i archiwum w Vitest. Ekrany planu, historii i progresji w Playwright. |
| body-weight | google-data | Dispatcher | DONE | Jeden pomiar na datę, średnia siedmiu kolejnych pomiarów i sześć zakresów zweryfikowane w Vitest i Playwright. |
| pwa-quality | wszystkie | Dispatcher | DONE | Build i lint poprawne. Vitest 15/15, Playwright 21/21 na trzech rozmiarach Edge, w tym powłoka offline. Zrzuty demonstracyjne w lokalnym katalogu `artifacts/qa`. |
| fit-windows | pwa-quality | Dispatcher, Integration | DONE | Samodzielny plik `Fit.exe` zawiera powłokę PWA, uruchamia lokalny serwer i okno przeglądarki w trybie aplikacji. Testy HTTP i Playwright 7/7 na serwerze z EXE. |
| production-diary | google-data | Dispatcher | DONE | Zatwierdzony prywatny plik w folderze ChatGPT - Treningi. Odczyt potwierdził trzy nagłówki tabel, dostęp właściciela i Europe/Warsaw. |
| production-tracker-extension | google-data | Dispatcher | DONE | Dodano i odczytano osiem zatwierdzonych nagłówków. Kontrolnie odczytano cztery formuły planu. |
| production-oauth | dziennik, tracker | Użytkownik, Dispatcher | BLOCKED | Bezpośredni OAuth PWA sprawdzono na danych syntetycznych. Odbiór wersji mobilnej na rzeczywistych danych wymaga docelowego adresu HTTPS i dodania jego originu w Google OAuth. |
| configuration-transfer | google-data | Dispatcher, Tester | LOCAL | Pobieranie i wczytywanie konfiguracji trzech arkuszy oraz klienta OAuth sprawdzone w Playwright na komputerze, tablecie i telefonie. Test odrzucenia wadliwego pliku zachowuje uzupełnione pola. |
| publication | pwa-quality | Dispatcher | DONE | Zatwierdzona statyczna wersja jest na publicznym `main`. [Workflow Pages](https://github.com/marcelzukowski/Fit/actions/runs/47332433896) zakończył się sukcesem. Na [stronie Fit](https://marcelzukowski.github.io/Fit/) potwierdzono tryb demo i ponowne otwarcie offline na trzech rozmiarach ekranu. Odbiór logowania Google na tym adresie należy do etapu `production-oauth`. |
| supabase-database | wszystkie domeny | Dispatcher, Integration | DONE | Migracja przeszła PGlite i zdalny dry-run. Wdrożono ją wyłącznie w projekcie Fit. Produkcyjny odczyt metadanych potwierdził cztery tabele z RLS, Realtime i brak uprawnień anonimowych do funkcji odczytu i zapisu. |
| supabase-fit-app | supabase-database | Dispatcher, UI Developer | DONE | W testach Playwright na trzech rozmiarach logowanie hasłem, ponowne otwarcie z sesją, zapis wagi, rozpoczęcie, serie i zakończenie treningu bez odświeżania na drugim urządzeniu, ZIP. |
| supabase-owner | supabase-fit-app | Użytkownik, Dispatcher | DONE | Jedno potwierdzone konto z hasłem ma dostęp właściciela. Produkcyjnie potwierdzono aktywne logowanie e-mailem oraz wyłączone Google i publiczną rejestrację. |
| supabase-data-cutover | supabase-owner | Użytkownik, Dispatcher | PENDING | Właściciel wykonuje pierwszy rzeczywisty login, jednorazowo przenosi kopię z dotychczasowego Fit i sprawdza aktualizację na swoich urządzeniach. |
| saturday-plan-variants | supabase-fit-app | Dispatcher | DONE | Baza Fit ma sześć aktywnych pozycji sobotniego planu. Leg Extension i Hip Adduction mają po dwa warianty. Zachowano 30 powiązanych wpisów historii. |
| workout-session-redesign | workout-tracking, supabase-fit-app | Dispatcher | DONE | Propozycje ciężaru i powtórzeń, potwierdzanie serii oraz zapis i zmiana nazw wariantów. Przeszło 40 testów Vitest i 27 testów Playwright. W publicznej wersji sprawdzono nowe zasoby, ekran logowania i powłokę PWA. [Wdrożenie GitHub Pages](https://github.com/marcelzukowski/Fit/actions/runs/47542624280). |
| workout-variant-history-reconciliation | workout-session-redesign | Dispatcher | DONE | Porównano 34 pozycje, 49 wariantów i 482 wpisy w arkuszu. Naprawiono przypisania w czterech pozycjach bazy i zachowano 488 wyników oraz otwartą sesję. Przeszło 43 testy Vitest i 27 testów Playwright. |
| recipe-weight-and-grams | recipe-book, nutrition-diary, supabase-fit-app | Dispatcher | DONE | Dodano szacunek masy gotowego przepisu, makro na 100 g, wpis w gramach i opcjonalny zapis pomiaru. Przeszło 59 testów Vitest i 30 syntetycznych testów Playwright na trzech rozmiarach ekranu. |
| recipe-preparation-steps | recipe-book, nutrition-diary | Dispatcher | DONE | Import rozpoznaje numer i instrukcję w jednej komórce sekcji przygotowania. Zapis własnego przepisu do książki wymaga co najmniej jednego kroku. Weryfikacja obejmuje dane syntetyczne importu, transakcję naprawczą i Playwright na trzech rozmiarach ekranu. |
| recipe-portion-macros | recipe-book, nutrition-diary | Dispatcher | DONE | Import pobiera makro pojedynczej porcji z karty przepisu. Szczegóły pokazują sumę dla wybranej liczby porcji. Weryfikacja obejmuje import, transakcję korekty katalogu i dziennik na trzech rozmiarach ekranu. |
| recipe-ingredient-filter-and-variant-edit | recipe-book, workout-session-redesign | Dispatcher | DONE | Katalog filtruje według wybranych produktów z bazy. Edycja wariantu zapisuje nazwę, ustawienia i skok ciężaru. Przeszło 65 testów Vitest i 33 testy Playwright, w tym synchronizacja wariantu. |

Wznów pracę w katalogu właściwego klonu. Projektowa konfiguracja Codex i nowe role zostaną wczytane w nowej sesji po otwarciu tego zaufanego katalogu. Zainstalowane lokalne ścieżki globalne, hooki RTK i ustawienia użytkownika zachowano. CLI z pakietu aplikacji raportował wersję 0.173.0-alpha.4.1.
