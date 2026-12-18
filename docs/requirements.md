# Wymagania Fit

Fit jest polskojęzyczną aplikacją dla jednej osoby. Działa jako PWA na telefonie, tablecie i komputerze z nawigacją Przepisy, Dziennik, Trening, Waga i Więcej. Marka Fit używa typografii Inter i palety #245B43, #173D31, #E6EFE4, #F7F6F1 oraz #DCE8B8. Makiety Figma obejmują istniejące ekrany, aktualizację marki i nowe widoki operacyjne.

## Dane i obsługa

- Po włączeniu wersji chmurowej prywatna baza Supabase Postgres przechowuje wpisy, aktywną sesję treningu, plan, historię, przepisy i preferencje. Jednorazowe przeniesienie kopii danych z poprzedniego Fit działa w pustej bazie.
- Konto właściciela loguje się e-mailem i hasłem w Supabase Auth. Rejestracja publiczna jest wyłączona. Fit zachowuje sesję w obrębie każdej instalacji. Otwarte urządzenia aktualizują dane automatycznie. IndexedDB utrwala kopię roboczą i kolejkę zapisów z automatycznym ponowieniem oraz ostrzeganiem o konflikcie.
- Projekt wykorzystuje statyczny React i TypeScript na GitHub Pages i zarządzane usługi Supabase. Produkcyjne źródła, sekrety i dane użytkownika pozostają poza repozytorium. ZIP z raportem zawiera JSON danych i tabele CSV.

## Przepisy i żywienie

- Katalog realizuje kategorie, wyszukiwanie po nazwie i składnikach, filtry i sortowanie makro na 100 g, ulubione i opcjonalne zdjęcia. Filtr składników pokazuje przepisy zawierające wszystkie wybrane produkty z bazy. Fit używa pomiaru masy gotowego przepisu, jeśli go zapisano. W pozostałych przepisach pokazuje jawnie oznaczony szacunek albo wartości na porcję, gdy brakuje danych. Produkty z porównywalnymi jednostkami masy są wyświetlane na 100 g.
- Tryb gotowania pokazuje kolejne kroki i udokumentowane przypisania składników. Lista zakupów sumuje id produktu z zgodnymi jednostkami.
- Dziennik według Europe/Warsaw obejmuje przepisy, produkty, wpisy ręczne, własne posiłki i szablony. Pozwala edytować i usuwać historię oraz określać niezależne cele obowiązujące od daty.
- Wpis przechowuje niezależne snapshoty. Można modyfikować skład, jednostki z wiarygodnym przelicznikiem i zjedzone porcje oraz przywracać oryginał. Przy znanej lub szacowanej masie przepisu można wpisać też zjedzone gramy. Braki w makro pozostają jawne. Aktualizacja książki albo szablonu nie przelicza historii.
- W gotowym przepisie można zmienić ilość składnika oraz dodać, usunąć lub podmienić składnik. Podgląd pokazuje makro jednej porcji, a zapis synchronizuje zmiany w prywatnej książce.

## Trening i waga

- Dzień planu można wybrać ręcznie. Pozycja ma jeden wariant wykonania na sesję oraz odrębną historię dla każdego wariantu. Dodawanie zamiennika wymaga zgodności celu.
- Trening zapisuje się po świadomym zakończeniu. Wymaga jednego wykonanego ćwiczenia i rozstrzygnięcia każdej pozycji. Maksimum to jedna zakończona sesja planu dziennie.
- Zmiana harmonogramu, pozycji i wariantów zachowuje identyfikatory i historię. Archiwalne wpisy spoza planu zostają do podglądu. Sposób liczenia progresji opisują [reguły treningu](training-rules.md).
- W trakcie sesji można edytować nazwę wariantu, jego domyślne ustawienia i skok ciężaru. Zapis aktualizuje wariant w planie i zachowuje serie bieżącej sesji. Zmienione ustawienia domyślne mają pierwszeństwo przed historią przy rozpoczynaniu kolejnej sesji.
- Waga pozwala poprawić jeden pomiar na datę, prezentuje dwa przebiegi i średnią siedmiu kolejnych pomiarów. Zakresy to 7 dni oraz 1, 3, 6, 12 i 60 miesięcy.

## Odbiór

Weryfikacja obejmuje logikę domenową, integrację na syntetycznych odpowiedziach Sheets, operacje UI i trzy rozmiary ekranu. Wymagana jest zgoda na utworzenie produkcyjnego dziennika, rozszerzenie produkcyjnego trackera i publikację.
