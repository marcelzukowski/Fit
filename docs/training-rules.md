# Reguły treningu

- Przy wejściu Fit porównuje dzień tygodnia w Warszawie z harmonogramem trackera. Wybór ręczny nie zmienia harmonogramu.
- Rozpoczęta sesja zawiera kopię planu i przygotowane serie. Zakończenie treningu zapisuje potwierdzone serie. Ćwiczenie zwija się po potwierdzeniu wszystkich zaplanowanych serii. Ćwiczenia bez potwierdzonych serii można pominąć w podsumowaniu.
- Nowy wariant i zmiana nazwy istniejącego wariantu zapisują się w planie i rozpoczętej sesji w jednym zapisie. Zmiana nazwy zachowuje identyfikator i historię wariantu.
- Kolejna sesja na tę samą datę jest blokowana. Zmiana historycznego wyniku zachowuje numer, sesję, dzień, datę, tryb i wariant. Archiwum pozostaje do odczytu.
- Propozycja obciążenia i powtórzeń korzysta z historii tego samego wariantu. Po wykonaniu górnej granicy zakresu we wszystkich planowanych seriach Fit proponuje wyższy ciężar i powrót do dołu zakresu. Wykresy korzystają z maksymalnego ciężaru roboczego i sumy powtórzeń w sesji.
- Średnia masy ciała używa siedmiu pomiarów bez względu na odstępy. Porównanie dwóch okien wymaga czternastu pomiarów.
