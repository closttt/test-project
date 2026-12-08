# «Таск менеджер» для macOS

Electron-оболочка вокруг задеплоенной CRM (`config.json` → `appUrl`) плюс нативный виджет macOS
«Сегодня». Сервер, ключи и данные остаются на Vercel + Supabase: приложение открывает тот же адрес,
поэтому каждый деплой сайта сразу виден в приложении. Пересобирать `.dmg` нужно, только если
меняется сама оболочка (`main.cjs`, `preload.cjs`, виджет в `native/`, иконки, адрес).

## Что внутри

| Часть | Где | Что делает |
|---|---|---|
| Основное окно | `main.cjs` | вся CRM; закрытие прячет окно, CRM живёт в фоне и обновляет виджет |
| Панель «Сегодня» | `main.cjs` → маршрут `/widget` (`src/pages/TodayWidget.tsx`) | маленькое окно без рамки: задачи на день, приоритет справа, всё правится на месте. ⌥⌘T, иконка в строке меню, клик по виджету. Esc прячет |
| Виджет macOS | `native/TodayWidget.swift` | задачи на день и приоритеты на рабочем столе / в Центре уведомлений; клик по задаче или «+» открывает панель (`taskmanager://task/<id>`, `taskmanager://add`) |
| Мост | `preload.cjs` ↔ `src/components/DesktopBridge.tsx` | веб-часть отдаёт снимок задач (`src/lib/todayTasks.ts`), приложение пишет его в `~/Library/Application Support/Task Manager Widget/today.json` и просит macOS перерисовать виджет модулем `widget-reload.node` (`native/WidgetReloadAddon.swift`) — из главного процесса: от отдельного бинаря macOS такой запрос не принимает |

Окна держат одно состояние: `DataProvider` слушает событие `storage` и принимает правки из
соседнего окна, а не затирает их своим сохранением.

Печатать текст внутри виджета macOS не даёт (и без Xcode нет кнопок, срабатывающих прямо в
виджете — нужен `appintentsmetadataprocessor`), поэтому правка — в панели.

## Сборка

```bash
cd desktop
npm install
npm run dist        # иконки → виджет (swiftc) → dist/Task-Manager-<версия>-arm64.dmg
```

Нужны только Command Line Tools (`xcode-select --install`), Xcode не нужен. `scripts/after-pack.cjs`
кладёт виджет в `Contents/PlugIns`, помощник — в `Contents/MacOS` и подписывает всё ad-hoc
изнутри наружу (виджет — со своими entitlements: песочница + чтение снимка).

Проверить вид виджета без установки:

```bash
cd native && xcrun swiftc -parse-as-library -D RENDER_PREVIEW -target arm64-apple-macos14.0 \
  TodayWidget.swift Preview.swift -o /tmp/preview && /tmp/preview /tmp   # → /tmp/widget-*.png
```

**Node 26: установка Electron ломается молча.** Распаковщик в `electron/install.js` кладёт
только `LICENSES.chromium.html`. Обход (zip к этому моменту уже в кэше):

```bash
cd node_modules/electron
Z=$(find ~/Library/Caches/electron -name "electron-v$(node -p "require('./package.json').version")-darwin-arm64.zip")
rm -rf dist && mkdir dist && ditto -x -k "$Z" dist && printf 'Electron.app/Contents/MacOS/Electron' > path.txt
```

## Почему бандл называется латиницей

`build.productName` = `Task Manager`. С кириллицей в имени бандла Electron 45 падает на старте
(SIGTRAP при инициализации Node, проверено 08.12.2026). Русское «Таск менеджер» Finder, Dock и меню
берут из `ru.lproj/InfoPlist.strings` (`build/locales/`) и `app.setName()` в `main.cjs`.

## Установка

Открыть `.dmg` → перетащить в «Программы». Приложение без подписи Apple: при первом запуске
правый клик → «Открыть» → «Открыть» (один раз). Если macOS пишет «повреждено»:
`xattr -dr com.apple.quarantine "/Applications/Task Manager.app"`.

Виджет: правый клик по рабочему столу → «Изменить виджеты» → найти «Таск менеджер» → «Сегодня».
