# Prywatna baza Fit

Fit działa pod dotychczasowym adresem GitHub Pages. W trybie chmurowym aplikacja komunikuje się bezpośrednio z Supabase Auth, Postgres i Realtime. Jedno konto właściciela loguje się adresem e-mail i hasłem. Waga, trening i dziennik zapisują się w Supabase.

## Włączenie wersji dla właściciela

1. Po zatwierdzeniu wdrożenia połącz CLI wyłącznie z projektem Supabase Fit. Porównaj `supabase migration list --remote` z lokalną historią i wykonaj `supabase db push --remote --dry-run`. Dla pierwszego przełączenia plan powinien pokazać tylko `202612040002_fit_cloud.sql`. Wdróż ten plan poleceniem `supabase db push --remote`. Migracja `202612040001_fit_google_sessions.sql` zachowuje historię poprzedniego wdrożenia Fit.
2. Wyłącz **Allow new users to sign up** w ustawieniach Authentication albo zastosuj ustawienie `auth.enable_signup = false` z konfiguracji repozytorium. Pozostaw aktywne logowanie e-mailem.
3. W Supabase → Authentication → Users → Add user → Create new user podaj swój e-mail i ustaw hasło. Zaznacz **Auto Confirm User**. Wpisz hasło wyłącznie w panelu i podczas logowania do Fit.
4. W Supabase → Authentication → Users skopiuj **User UID** utworzonego konta. Dodaj go raz w SQL Editor. Do chwili dodania UUID konto nie ma dostępu do danych.

   ```sql
   insert into public.fit_cloud_owners (user_id)
   values ('TU-WSTAW-UUID-WŁAŚCICIELA'::uuid)
   on conflict do nothing;
   ```

5. W GitHub → Settings → Secrets and variables → Actions → Variables ustaw `VITE_FIT_SUPABASE_URL` z adresem projektu oraz `VITE_FIT_SUPABASE_PUBLISHABLE_KEY` z kluczem zaczynającym się od `sb_publishable_`. Uruchom po zatwierdzonej publikacji workflow **Publikacja Fit w GitHub Pages**.
6. Zaloguj się tym samym kontem na każdym urządzeniu. Supabase odnawia sesję w obrębie danej instalacji. Wylogowanie dotyczy bieżącej instalacji. Wyczyszczenie danych przeglądarki lub unieważnienie sesji może wymagać ponownego logowania.

RLS blokuje dostęp do tabel prywatnych. Fit używa funkcji bazy, które sprawdzają UUID z sesji i listę właścicieli. Realtime przekazuje uprawnionemu właścicielowi sygnał o nowej rewizji, po czym Fit automatycznie wczytuje dane. Po powrocie do aplikacji lub po odzyskaniu połączenia następuje dodatkowe sprawdzenie. Zapis offline czeka w pamięci urządzenia do potwierdzenia przez serwer. Jeśli oba urządzenia zmienią ten sam wpis, Fit sygnalizuje konflikt i chroni zatwierdzoną wersję.

## Jednorazowe przeniesienie lokalnej kopii

1. Dokończ kolejkę w dotychczasowym Fit przed przełączeniem. Wybierz urządzenie i profil, na którym poprzedni Fit wcześniej odczytał wszystkie trzy arkusze. Zachowaj dane witryny w przeglądarce do zakończenia przenoszenia.
2. Na tym samym adresie i profilu otwórz nowy Fit. Wybierz **Ustawienia → Przenieś lokalną kopię Fit**. Porównaj datę oraz liczby w podsumowaniu i zatwierdź import. Przeniesienie korzysta z ostatniej kopii na urządzeniu, razem z aktywnym treningiem, wersjami roboczymi i preferencjami.
3. Sprawdź najnowszy pomiar, plan, historię treningów i dziennik. Import działa raz w pustej bazie. Jeżeli Fit zgłasza brak lokalnej kopii, sprawdź poprzedni adres i profil, zanim zaczniesz zapisywać nowe dane.
4. W **Ustawienia → Pobierz raport** pobierz ZIP z aktualną lokalną kopią potwierdzonego stanu bazy. `fit.json` zawiera całość danych aplikacji, w tym aktywną sesję treningową, ulubione, elementy listy zakupów i preferencje. CSV obejmują główne tabele. Przed pobraniem sprawdź, czy kolejka zapisów jest pusta. Raport pomija konfigurację źródeł i dane uwierzytelniania.

Logowanie, import lokalnej kopii i codzienna praca w nowym Fit nie wymagają Google Cloud. Dotychczasowe arkusze możesz zachować jako archiwum.

## Instalacje i test

Na iPhonie i iPadzie użyj Safari i opcji **Dodaj do ekranu początkowego** na opublikowanej stronie. Na Windowsie możesz użyć aplikacji zainstalowanej z tego samego adresu lub nowego Fit.exe. Samodzielny EXE buduje się z obiema zmiennymi Supabase. Każdy adres utrzymuje oddzielną sesję przeglądarki.

Zapisz w Fit jeden rzeczywisty pomiar i sprawdź na drugim, otwartym urządzeniu, czy pojawił się bez przeładowania. Zrób to samo podczas zwykłego treningu z rozpoczęciem sesji, jedną serią i zakończeniem. Potem ponownie otwórz Fit i potwierdź zachowanie logowania. Testy syntetyczne korzystają z lokalnego Postgresa PGlite i symulowanych odpowiedzi API.
