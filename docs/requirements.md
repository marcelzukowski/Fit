# Wymagania Fit

Fit jest polskojęzyczną aplikacją dla jednej osoby. Działa jako PWA na telefonie, tablecie i komputerze z nawigacją Przepisy, Dziennik, Trening, Waga i Więcej. Marka Fit używa typografii Inter i palety #245B43, #173D31, #E6EFE4, #F7F6F1 oraz #DCE8B8. Makiety Figma obejmują istniejące ekrany, aktualizację marki i nowe widoki operacyjne.

## Dane i obsługa

- Odczyt prywatnej książki, odczyt i zapis osobnego dziennika oraz kontrolowany odczyt i zapis istniejącego trackera. Jedna rola przypada na jeden unikalny plik. Google OAuth i konfiguracja urządzenia poprzedzają połączenie.
- Ręczne odświeżanie, kopia ostatnich danych, odczyt kontrolny po zapisie, ręczne ponowienie kolejki oraz ostrzeganie o konflikcie. Token jest używany w pamięci. IndexedDB przechowuje robocze dane i lokalne preferencje.
- Projekt wykorzystuje statyczny React i TypeScript, bez serwera aplikacji, zewnętrznej bazy, własnych kont, AI, XLSX i synchronizacji w tle. Produkcyjne źródła, sekrety i dane użytkownika pozostają poza repozytorium.

## Przepisy i żywienie

- Katalog realizuje kategorie, wyszukiwanie po nazwie i składnikach, filtry i sortowanie makro, ulubione i opcjonalne zdjęcia. Makro standardowej porcji pozostaje stałe przy skalowaniu batcha. Makro z masy końcowej wymaga potwierdzonego pomiaru.
- Tryb gotowania pokazuje kolejne kroki i udokumentowane przypisania składników. Lista zakupów sumuje id produktu z zgodnymi jednostkami.
- Dziennik według Europe/Warsaw obejmuje przepisy, produkty, wpisy ręczne, własne posiłki i szablony. Pozwala edytować i usuwać historię oraz określać niezależne cele obowiązujące od daty.
- Wpis przechowuje niezależne snapshoty. Można modyfikować skład, jednostki z wiarygodnym przelicznikiem i zjedzone porcje oraz przywracać oryginał. Braki w makro pozostają jawne. Aktualizacja książki albo szablonu nie przelicza historii.

## Trening i waga

- Dzień planu można wybrać ręcznie. Pozycja ma jeden wariant wykonania na sesję oraz odrębną historię dla każdego wariantu. Dodawanie zamiennika wymaga zgodności celu.
- Trening zapisuje się po świadomym zakończeniu. Wymaga jednego wykonanego ćwiczenia i rozstrzygnięcia każdej pozycji. Maksimum to jedna zakończona sesja planu dziennie.
- Zmiana harmonogramu, pozycji i wariantów zachowuje identyfikatory i historię. Archiwalne wpisy spoza planu zostają do podglądu. Sposób liczenia progresji opisują [reguły treningu](training-rules.md).
- Waga pozwala poprawić jeden pomiar na datę, prezentuje dwa przebiegi i średnią siedmiu kolejnych pomiarów. Zakresy to 7 dni oraz 1, 3, 6, 12 i 60 miesięcy.

## Odbiór

Weryfikacja obejmuje logikę domenową, integrację na syntetycznych odpowiedziach Sheets, operacje UI i trzy rozmiary ekranu. Wymagana jest zgoda na utworzenie produkcyjnego dziennika, rozszerzenie produkcyjnego trackera i publikację.
