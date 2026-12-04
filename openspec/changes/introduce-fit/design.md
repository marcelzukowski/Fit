# Design

Dane trwałe w Google Sheets. Browser OAuth Google Identity Services i jawnie przypisane role źródeł. IndexedDB utrwala poprzedni poprawny odczyt oraz operacje oczekujące. Zapis sprawdza bieżący rekord, wysyła ograniczony batch i potwierdza wynik przez odczyt. Trwałe identyfikatory i formuły pozostają podstawą kompatybilności. Tryb demo nie łączy się z Google. Więcej w docs/architecture.md.
