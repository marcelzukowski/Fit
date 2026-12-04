# Architektura

Vite buduje SPA React do ścieżki `/Fit/`. HashRouter zapewnia odświeżanie podstron na hostingu statycznym. Service worker pobiera wyłącznie pliki wersji Fit, korzysta z cache powiązanego ze ścieżką i akceptuje ręczną aktualizację. Żądania API omijają cache PWA.

## Tryb chmurowy

- `cloudProvider.tsx` obsługuje logowanie hasłem, zapis sesji Supabase Auth, powiadomienia Realtime i wznawianie synchronizacji po powrocie do aplikacji. Import korzysta z lokalnej kopii poprzedniego Fit.
- `cloudRecords.ts` rozkłada dane na niezależne rekordy. `cloudSync.ts` przechowuje kolejkę w IndexedDB przed zapisem i porównuje rekordy z aktualną rewizją serwera. Rozłączne zmiany mogą się połączyć. Konflikt tego samego rekordu wymaga decyzji użytkownika. Kolejne połączenie może bezpiecznie ponowić żądanie z tym samym identyfikatorem.
- Baza egzekwuje uprawnienia właściciela, unikalny wpis wagi na datę i pojedynczy aktywny trening. Zapis zestawu zmian i przyrost rewizji są jedną transakcją. Realtime obserwuje rewizję. Raport z danych aplikacji powstaje w przeglądarce.

## Wersja arkuszowa i demo

- `recipes.ts` i `nutrition.ts` przeliczają dane bez zapisu. `diary.ts` i `tracker.ts` walidują schematy oraz przygotowują jawne operacje arkusza.
- `sheets.ts` udostępnia odczyt i zapis wyłącznie do wskazanych ról. Używa grupowych odczytów i jawnego typu String dla tekstów użytkownika. OAuth i token istnieją tylko w pamięci procesu przeglądarki.
- `state.tsx` synchronizuje pamięć lokalną i chmurę. IndexedDB przechowuje niezależną przestrzeń demonstracyjną oraz wersję użytkownika. Po udanym odczycie źródeł zapisuje kopię. Weryfikuje konflikt na podstawie wartości z chwili rozpoczęcia edycji.
- Kolejka utrwala żądanie przed próbą zapisu. Odczyt przed zapisem ustala lokalizację i aktualną wartość. Po atomowym batchu w ramach jednego pliku aplikacja odczytuje rekordy kontrolne. Niejednoznaczny wynik nadal pozostaje w kolejce. Ponowienie najpierw sprawdza istniejący rekord.
- Blokada przeglądarki ogranicza nakładanie się zapisów na tym samym profilu. Google Sheets nie udostępnia tutaj transakcyjnego upsertu ani porównywania wersji po stronie serwera. Dwie operacje z różnych urządzeń mogą wejść w wyścig. Fit sygnalizuje obserwowalne konflikty, bez gwarancji exactly once.

Dane w trybie demo powstają lokalnie. Pamięć IndexedDB podlega ochronie profilu przeglądarki i może być wyczyszczona przez użytkownika lub system.
