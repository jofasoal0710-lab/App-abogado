# Pruebas de navegador

Prueba de humo con Playwright. Usa **solo datos de demostración**.

```bash
npm run db:migrate && npm run db:seed -- --demo
npm run build && npm start &
BASE_URL=http://localhost:3000 E2E_ADMIN_PASSWORD=… E2E_DEMO_PASSWORD=… npm run e2e
```

Lo que comprueba: que cada pantalla principal abra sin error, que no haya fallos de accesibilidad (WCAG 2 A y AA) en
las más usadas, que en teléfono no haya desplazamiento lateral, los permisos básicos y que se pueda agendar una cita en video.
En GitHub corre en el trabajo `navegador` de `.github/workflows/ci.yml`.
