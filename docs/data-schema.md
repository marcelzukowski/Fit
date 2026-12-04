# Kontrakty danych

## Recipe Schema 1.0

- `Spis przepisów` ma nagłówki w wierszu 3. Kolumna A może zawierać HYPERLINK z gid, a kolumny C–F mogą odwoływać się do zakładki przepisu. Identyfikator zakładki jest trwałym identyfikatorem przepisu.
- `Baza składników` ma kolumny A:M, m.in. ID, Produkt, Baza makro, cztery wartości odżywcze i Dzielnik. Kolejność makro to kcal, białko, węglowodany i tłuszcz.
- Indywidualna karta zawiera liczbę porcji zwykle w H2, makro porcji B4:E4, wiersz opisu i tabelę `Składnik | Ilość batch | Jednostka | Na 1 porcję | Sekcja | Uwagi | ID bazy | Etap składnika`. Instrukcje są zwykle numerowane pod nagłówkiem Przygotowanie. Rozbieżności obejmują brak treści niektórych kroków, opisowe przypisania składników i różne podstawy makro. Aplikacja nie zgaduje ilości rozdzielonych między kroki.
- Książka jest tylko do odczytu. Wartości zapisane w formułach są pobierane jako wartości efektywne. Brak lub błąd daje nieznaną wartość lub zgłoszenie o niepoprawnej karcie. Opcjonalne zdjęcia można prezentować, gdy źródło ich dostarcza lub w trybie demo.

## Nutrition Diary Schema 1.0

Nagłówki są opisane w [konfiguracji](google-setup.md). Wiersze posiłków i szablonów są identyfikowane przez UUID. Klucz celu to data ISO. Jednorazowe i szablonowe posiłki mają bazę ilości przypisaną do liczby porcji. Oryginał wpisu opisuje jedną porcję, a zapis aktualny całą zjedzoną ilość. Bilans pochodzi z posiłków oraz obowiązującego celu. Własne produkty w snapshotach nie zasilają katalogu składników.

## Tracker

- `Plan` A:M i `Warianty` A:K, nagłówki w wierszu 6. Łączenie legacy wykorzystuje jawny identyfikator w H i identyfikatory XLOOKUP w J/K. Zachowujemy formuły i osobne wiersze archiwum.
- `Historia siłowa` A:W, nagłówki w wierszu 6. A to numer wpisu, B data, C identyfikator sesji, D tryb, E dzień, F wariant, G tekst wyniku, H obciążenie, I:T cztery serie po trzy wartości, U:W ustawienia, uwagi i status. Opcjonalne uwagi serii są kodowane w końcówce pola Uwagi w sekcji `[Fit serie]`. Wpis zachowuje istniejące formuły G.
- `Masa ciała` A:G, nagłówki w wierszu 6. Zapis dotyka A, B i G. Dla wcześniejszej daty Fit przesuwa dane chronologicznie w tych trzech kolumnach. Formuły C:F pozostają w wierszach. Na nowym pustym końcu Fit dodaje formuły tylko w wolnych komórkach.
- Rozszerzenie nagłówków zatwierdzone i zweryfikowane 4 grudnia 2026:

| Arkusz i zakres | Nagłówki |
| --- | --- |
| Plan N6:Q6 | `fit_position_id`, `fit_muscle`, `fit_goal`, `fit_archived` |
| Warianty L6:O6 | `fit_position_id`, `fit_equipment`, `fit_load_type`, `fit_increment` |

Przy podłączaniu starszej kopii sprawdź przed migracją, czy pola są wolne, i zweryfikuj zapis na kopii syntetycznej. Fit wykrywa nagłówki i wpisuje nowe powiązania przy zmianie danej pozycji. Zmiany zależne od rozszerzenia wymagają nagłówków.
