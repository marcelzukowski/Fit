# Reguły treningu

- Przy wejściu Fit porównuje dzień tygodnia w Warszawie z harmonogramem trackera. Wybór ręczny nie zmienia harmonogramu.
- Rozpoczęta sesja zawiera snapshot pozycji. Pozycja jest wykonana po wpisaniu co najmniej jednej poprawnej serii albo jawnie pominięta. Fit zapisuje wyłącznie wykonane ćwiczenia, do czterech serii zgodnie z bieżącym schematem. Po zmianie wariantu wyniki trzeba wpisać dla wybranego wariantu.
- Zamiennik jest wariantem pozycji. W trakcie sesji jest roboczy. Przy ręcznym zakończeniu wykonany nowy wariant i odpowiednie rekordy historii trafiają do jednego batcha.
- Kolejna sesja na tę samą datę jest blokowana. Zmiana historycznego wyniku zachowuje numer, sesję, dzień, datę, tryb i wariant. Archiwum pozostaje do odczytu.
- Progresja jest podwójna, per wariant. Cel to górna granica zakresu we wszystkich planowanych seriach. Następny skok jest warunkowy i opiera się na wpisanym skoku oraz właściwej technice. Wykresy korzystają z maksymalnego ciężaru roboczego i sumy powtórzeń w sesji.
- Średnia masy ciała używa siedmiu pomiarów bez względu na odstępy. Porównanie dwóch okien wymaga czternastu pomiarów.
