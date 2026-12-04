# Wdrożenie i PWA

Wymagany jest Node.js zgodny z polem `engines` użytej wersji Vite. Workflow GitHub Pages używa Node.js 24.

```sh
npm ci
npm run lint
npm test
npm run build
npm run preview
```

`dist/` jest gotowy dla hostingu statycznego pod `/Fit/`. Po zatwierdzeniu publikacji wybierz **Settings → Pages → GitHub Actions**, a następnie uruchom ręcznie workflow **Publikacja Fit w GitHub Pages**. Workflow testuje projekt i przekazuje na Pages wyłącznie zawartość `dist/`. [Publikowanie z GitHub Actions](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)

Publiczny adres Pages udostępnia powłokę Fit. Dostęp do arkuszy jest kontrolowany przez konto Google i udostępnienia poszczególnych plików. Ustaw adres strony bez `/Fit/` w **Authorized JavaScript origins** klienta Google OAuth. Client ID i adresy arkuszy skonfiguruj w Fit na urządzeniu. Na niestandardowej domenie lub innej ścieżce dostosuj `base` w Vite.

W Androidzie instalację udostępnia menu przeglądarki. Na iPhonie i iPadzie użyj Safari i **Udostępnij → Do ekranu początkowego**. W Windows lub macOS użyj przeglądarki, która obsługuje instalację PWA. Pierwsze otwarcie sprawdza dostęp do powłoki aplikacji. Kolejne uruchomienia mają dostęp do powłoki offline, ostatniej kopii danych i lokalnych szkiców.

Aby uruchomić E2E, zbuduj projekt, zainstaluj Chromium poleceniem `npx playwright install chromium` lub ustaw `FIT_BROWSER=msedge` dla lokalnego Edge i wykonaj `npm run test:e2e`.

[Vite — wdrażanie na GitHub Pages](https://vite.dev/guide/static-deploy.html#github-pages)
