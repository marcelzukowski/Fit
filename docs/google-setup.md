# Konfiguracja Google

1. W Google Cloud wybierz istniejący prywatny projekt lub utwórz projekt dla Fit. Włącz **Google Sheets API**.
2. Skonfiguruj Google Auth Platform. Dla prywatnego konta wybierz odbiorców External w trybie Testing i dodaj własny adres do Test users.
3. Utwórz klienta OAuth typu **Web application**. Dodaj do Authorized JavaScript origins adres uruchomienia, np. `http://localhost:5173`, a dla publikacji `https://<konto>.github.io`. Wpisz ścisły origin bez ścieżki `/Fit/`. Aplikacja wykorzystuje popup i nie potrzebuje adresu przekierowania ani sekretu klienta.
4. Uruchom Fit, otwórz **Ustawienia → Google Sheets**, wpisz publiczny Client ID i podaj prywatne URL lub ID trzech różnych plików. Wybierz **Połącz z Google** albo **Tylko odczyt**. Udziel dostępu przez konto mające odpowiednie prawa do wszystkich plików.
5. Udany odczyt potwierdza dostęp do danych i nagłówki. Weryfikacja prawa zapisu dla konkretnego pliku następuje podczas autoryzowanego zapisu i odczytu kontrolnego. Zakres OAuth dotyczy API Sheets, a prawa do konkretnych plików wynikają z udostępnienia. Fit ogranicza zapis do roli dziennika i trackera oraz do wskazanych zakładek i pól. Pliki pozostają prywatne.

Aby skorzystać z tych samych ustawień na kolejnym urządzeniu, wybierz **Pobierz konfigurację** w Fit na urządzeniu z uzupełnionym formularzem. Na drugim urządzeniu otwórz **Ustawienia → Google Sheets → Wczytaj konfigurację** i wybierz `fit-konfiguracja.json`. Potwierdź odczyt lub zapis przez Google. Plik zawiera identyfikator klienta OAuth i identyfikatory trzech arkuszy. Przechowuj go prywatnie.

## Nowy dziennik

Utwórz prywatny arkusz `Fit_Dziennik_zywieniowy` po uzyskaniu zgody. Ustaw lokalizację Polska i strefę Europe/Warsaw. Dodaj trzy zakładki i wklej ich nagłówki od A1. Każda linia w bloku jest rozdzielona tabulatorami.

**Posiłki**

```text
entry_id	date	time	meal_type	source_type	recipe_id	template_id	meal_name	portions	kcal	protein_g	carbs_g	fat_g	modified	original_snapshot_json	ingredients_snapshot_json	created_at	updated_at
```

**Własne posiłki**

```text
template_id	name	portions	ingredients_snapshot_json	kcal	protein_g	carbs_g	fat_g	created_at	updated_at
```

**Cele**

```text
date	kcal	protein_g	carbs_g	fat_g
```

Ważne kolumny zapisuje Fit. Bez ręcznej zmiany formatowania pól daty w dzienniku aplikacja zapisuje wartości ISO jako tekst. Rozszerzenie trackera jest opisane w [kontraktach danych](data-schema.md). Sprawdź operacje zapisu najpierw na oddzielnych syntetycznych plikach.

[Google Identity Services — przeglądarkowy dostęp OAuth](https://developers.google.com/identity/oauth2/web/guides/use-token-model)
