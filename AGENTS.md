# Fit Dispatcher

Pracuj w tym repozytorium i kontynuuj od [docs/task-ledger.md](docs/task-ledger.md). Wymagania są w [docs/requirements.md](docs/requirements.md).

- Fit jest prywatną PWA dla jednej osoby. Wersja chmurowa korzysta z Postgresa i konta z hasłem w Supabase. Dane poprzedniej wersji można przenieść z jej kopii lokalnej.
- Dane importowane z arkuszy odczytuj wyłącznie. Zachowuj historię i identyfikatory. Produkcyjny schemat zmieniaj po osobnej zgodzie.
- Testuj na danych syntetycznych. Nie umieszczaj w Git identyfikatorów źródeł, historii, danych OAuth ani prywatnych zrzutów.
- Przed Platformą Google lub aktualizacją zależności sprawdź dokumentację Context7. Stosuj RTK zgodnie z konfiguracją użytkownika i Serenę tam, gdzie przyspiesza analizę.
- Deleguj zadania o różnych plikach i kryteriach akceptacji. Używaj najwyżej dwóch równoczesnych subagentów. Agenci podrzędni pracują bez dalszej delegacji.
- Przed lokalnym commitem uruchom adekwatne testy. Publikacja i wdrożenie wymagają osobnej zgody.
