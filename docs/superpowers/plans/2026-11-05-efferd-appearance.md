# Alternative PMS appearance

User reference: https://efferd.com/view/dashboard-3. Keep the right work area light and retain current appearance for comparison.

- Keep existing Dashboard component/CSS intact. Add a separate alternative dashboard using the same real timeline and meals APIs.
- Palette: sidebar #171717, selected #2b2b2b; workspace #fafafa; panels #ffffff; ink #202020; muted #737373; line #e8e8e8; reserved semantic green/amber/red. Existing Inter font, compact medium-weight labels, 14px cards, flat borders.
- Shell: inset rounded light workspace, thin breadcrumb header, grouped monochrome sidebar and compact hotel selector. Four real KPI cards; wide occupancy chart beside availability ring; arrivals/departures table and housekeeping/category panels; preserve meals information.
- Add persistent browser-only appearance switch: Classic / Efferd light. Default to new option for review; switching back renders original dashboard and sidebar styles. No backend or Avia changes.
- Check pure occupancy helper with real booking filters; frontend tests/build, targeted lint, browser comparison and screenshots in both appearances. Mobile layout and keyboard focus.

## Result
- Added DashboardEfferd and local-only persistent Classic / Efferd-light selector. Original Dashboard and its CSS unchanged.
- Other PMS sections consume optional scoped neutral color tokens with exact original color fallbacks.
- Frontend90 tests pass, Vite build and targeted ESLint pass.
- Browser verified both modes, reload persistence, period selector, arrivals/departures tabs, rooms navigation and light content.
- Responsive check390px: document width390, main width320, no page horizontal overflow; viewport reset afterwards.
- Comparison screenshots: /tmp/kars-classic-saved.png and /tmp/kars-efferd-light.png.
- Backend, data, financial rules and Avia unchanged by this appearance task.

### Дополнение: боковое меню и профиль

Реализовано сворачивание Efferd до панели 64 px с анимацией 220 мс и сохранением состояния. Профиль представлен одним меню справа вверху; классический вариант сохранён. Проверены перезагрузка, переключение оформления, меню аккаунта и мобильное меню без горизонтального переполнения. Сборка, адресный ESLint и 90 тестов интерфейса проходят.
