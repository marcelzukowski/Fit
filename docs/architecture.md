# Architektura

Vite buduje SPA React do ścieżki `/Fit/`. HashRouter zapewnia odświeżanie podstron na hostingu statycznym. Service worker pobiera wyłącznie pliki wersji Fit, korzysta z cache powiązanego ze ścieżką i akceptuje ręczną aktualizację. API Google omija cache PWA.

- `recipes.ts` i `nutrition.ts` przeliczają dane bez zapisu. `diary.ts` i `tracker.ts` walidują schematy oraz przygotowują jawne operacje arkusza.
- `sheets.ts` udostępnia odczyt i zapis wyłącznie do wskazanych ról. Używa grupowych odczytów i jawnego typu String dla tekstów użytkownika. OAuth i token istnieją tylko w pamięci procesu przeglądarki.
- `state.tsx` synchronizuje pamięć lokalną i chmurę. IndexedDB przechowuje niezależną przestrzeń demonstracyjną oraz wersję użytkownika. Po udanym odczycie źródeł zapisuje kopię. Weryfikuje konflikt na podstawie wartości z chwili rozpoczęcia edycji.
- Kolejka utrwala żądanie przed próbą zapisu. Odczyt przed zapisem ustala lokalizację i aktualną wartość. Po atomowym batchu w ramach jednego pliku aplikacja odczytuje rekordy kontrolne. Niejednoznaczny wynik nadal pozostaje w kolejce. Ponowienie najpierw sprawdza istniejący rekord.
- Blokada przeglądarki ogranicza nakładanie się zapisów na tym samym profilu. Google Sheets nie udostępnia tutaj transakcyjnego upsertu ani porównywania wersji po stronie serwera. Dwie operacje z różnych urządzeń mogą wejść w wyścig. Fit sygnalizuje obserwowalne konflikty, bez gwarancji exactly once.

Dane w trybie demo powstają lokalnie. Pamięć IndexedDB podlega ochronie profilu przeglądarki i może być wyczyszczona przez użytkownika lub system.
