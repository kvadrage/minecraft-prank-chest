# Загрузка Prank Chest на CurseForge (и MCPEDL) — пошагово

Страница уже опубликована (проект 1871047, https://www.curseforge.com/minecraft-bedrock/addons/prank-chest, она же
https://mcpedl.com/prank-chest/). Для новой версии нужен только **раздел 7**, остальное — как страница создавалась.

Всё нужное лежит в этой папке (`store/curseforge/`):

| Файл | Куда |
|---|---|
| `summary.txt` | поле **Summary** |
| `description.md` | поле **Description** (режим **Markdown**) |
| `changelog-v0.5.2.md` | поле **Changelog** при загрузке файла (у 0.5.1 был `changelog-v0.5.1.md`) |
| `images/avatar-400x400.png` | **Avatar / Logo** |
| `images/gallery-*.png` | вкладка **Images** (подписи — в разделе 3) |
| `images/mcpedl-banner-720x340.png` | вкладка **Images**, название картинки строго `MCPEDL` |
| `src/make_store_images.py` | как собраны картинки: аватар вырезан из иконки пака, остальные — кадры настоящей игры |

Файл первой загрузки: `PrankChest-v0.5.1.mcaddon` — из релиза
https://github.com/kvadrage/minecraft-prank-chest/releases/tag/v0.5.1 (тот же файл, что прошёл бета-тест; сборка
`npm run build` даёт те же файлы в другом zip). Для игр 1.21.50–1.21.9x можно отдельным файлом
выложить `PrankChest-v0.4.0.mcaddon` (релиз https://github.com/kvadrage/minecraft-prank-chest/releases/tag/v0.4.0) с
версиями только 1.21.50–1.21.90.

## 0. Картинки уже готовы

Аватар с 0.5.2 — та же картинка, что иконка пака в игре: нарисованный сундук с красным глазом (решение владельца,
2026-12-21). Галерея и баннер сняты 2026-12-12 в настоящей игре (Android 1.26.70.3, эмулятор, `tools/client-emu`) и собраны
скриптом `src/make_store_images.py`. Исходные кадры лежат в
`docs/agents/tasks/2026-11-30-client-emulation/artifacts/local/captures/store-raw-2026-12-12/` и в git не входят.
В галерее только кадры настоящей игры, поэтому пометка по правилу «AI Misleading Content Disclosure» не нужна.

## 1. Создать проект

authors.curseforge.com → **Create Project** → игра **Minecraft Bedrock**.

| Поле | Значение |
|---|---|
| Class | **Addons** (в файле и behavior-, и resource-пак) |
| Name | `Prank Chest` — без «Minecraft», «addon» и номера версии |
| Summary | из `summary.txt` (одно предложение) |
| Description | переключить редактор на **Markdown** и вставить `description.md` целиком |
| Main category | **Multiplayer** |
| Additional categories | **Vanilla+**, **Survival** (не больше 4, только подходящие) |
| Avatar | `images/avatar-400x400.png` (PNG, не webp) |
| License | **Apache License version 2.0** |
| Project Distribution (3rd party) | **ВКЛЮЧИТЬ** — без этого не будет MCPEDL |
| Experimental | **ВЫКЛЮЧИТЬ** — иначе проект не попадёт в поиск и не синхронизируется |
| Allow comments | включить |

После создания, во вкладках проекта:
- **Source**: `https://github.com/kvadrage/minecraft-prank-chest`
- **Issues**: `https://github.com/kvadrage/minecraft-prank-chest/issues`
- Donation — не заполнять (если появится, ссылки только внизу описания).

## 2. Загрузить файл

Вкладка **Files** → **Upload File**:

| Поле | Значение |
|---|---|
| File | `PrankChest-v0.5.1.mcaddon` |
| Display Name | `Prank Chest 0.5.1` |
| Release Type | **Release** (бета-тест пройден 2026-12-12) |
| Supported Versions | все от **1.21.100** до **26.70** (проверено на 1.26.13, 1.26.66 и 1.26.70 — в том числе в настоящей игре Android 1.26.70.3; на 1.21.100 — запуск и базовые проверки). Ниже 1.21.100 v0.5 не загружается (Script API 2.1.0) |
| Changelog | вставить `changelog-v0.5.1.md` |
| Related Projects | ничего |
| Release Options | публиковать автоматически после модерации |

## 3. Картинки

Вкладка **Images**, в таком порядке. Первые 20 уходят на MCPEDL. В колонке справа — название картинки, его вписывать
при загрузке:

| # | Файл | Title |
|---|---|---|
| 1 | `gallery-01-before-after.png` (обложка) | Before and 50 seconds later. The bread didn't make it. |
| 2 | `gallery-04-which-one.png` | Everyone knows one is a P-Chest. Which one? That's the game. |
| 3 | `gallery-05-pbook.png` | The P-Book: the rules for everyone, settings for operators |
| 4 | `gallery-06-what-becomes-what.png` | What becomes what, right in the book. No wiki needed. |
| 5 | `gallery-07-delay.png` | Operators pick the delay: a preset, or anything up to 24 h |
| 6 | `gallery-08-chest-check.png` | Operators tap a chest with the book: "This is a P-chest." |
| 7 | `gallery-09-recipe.png` | Recipe: planks, a tripwire hook, redstone. It's a trap. |
| 8 | `gallery-10-creative.png` | P-Chest hides among the normal chests in creative |
| 9 | `mcpedl-banner-720x340.png` | **MCPEDL** (ровно так, иначе синхронизация не подхватит баннер) |

## 4. MCPEDL

1. mcpedl.com → свой профиль → **Connected Accounts** → привязать CurseForge.
2. Ничего больше загружать на MCPEDL не нужно: после одобрения первого файла на CurseForge
   страница появится там сама, с пометкой «Published on CurseForge». Дальнейшие обновления
   синхронизируются автоматически: файл 0.5.2 и его список изменений («Latest changes») появились там за несколько минут,
   описание в ту ночь ещё оставалось старым.
3. Настоящий сайт — **mcpedl.com** (не .org и не похожие адреса).

## 5. Модерация

- Срок не обещают (обычно от пары дней). Если вернут на доработку — исправить и отправить
  снова; **не удалять и не перезаливать проект**, чтобы обойти отказ.
- Главный риск — правило *Anti-Griefing* («negatively impact players»). Описание уже подано
  как розыгрыш для своих миров, с честным предупреждением и настройкой задержки; похожие
  одобренные проекты на CurseForge: *Trap Setter* (curseforge.com/minecraft-bedrock/addons/trap-setter),
  *CTM: Crafy's Troll Menu* (curseforge.com/minecraft-bedrock/addons/ctm) — перед тем как
  ссылаться, откройте ссылки и убедитесь, что проекты опубликованы. Если модератор
  спросит — ответить в том же духе: ставит владелец мира, ничего не делает с чужими
  серверами, всё описано заранее.

## 6. По желанию

- **Reward Program** (деньги за популярность): нужен 2FA и переключатель «I want to join the
  Author Rewards Program». Сначала проверьте, какой способ выплаты доступен в вашей стране
  (PayPal, Payoneer, подарочные карты). Для нишевого аддона доход, скорее всего, около нуля.
- **Видео** 20–30 секунд на YouTube — вставить в описание (видео разрешены, ссылки на
  скачивание — нет).
- **Тексты страницы** проверены 2026-12-12 на правдивость и на правило Anti-Griefing. Ревьюеры: модератор
  CurseForge, модератор MCPEDL, родитель/игрок, разбор одобренных похожих аддонов. Не возвращайте фразы, которые
  обещают, что P-сундук никто не отличит: операторы отличают его книгой и `/prankchest:scan`.
- **Planet Minecraft** — второй канал: раздел Mods, тег Bedrock; текст и картинки те же.

## 7. Следующие версии

1. Версию поднять везде (манифесты, имена и описания паков, `main.js`, `package.json`): сборка сверяет сама. Файл с
   тем же номером игра не примет.
2. Вкладка **Files** → **Upload File**: `PrankChest-v<версия>.mcaddon` из релиза на GitHub, Display Name
   `Prank Chest <версия>`, Release Type **Release**, Supported Versions — от **1.21.100** до самой новой в списке,
   Changelog — `changelog-v<версия>.md`.
3. Для 0.5.2 ещё: **Description** заменить целиком на `description.md` (теперь только английский, со списком языков и
   порядком обновления), **Avatar** — на `images/avatar-400x400.png`. Файл ждёт модерации (первый ждал
   три дня, 0.5.2 — пять минут), и всё это время скачивается старая версия, поэтому новое в описании помечено словами
   «from 0.5.2 on». Ссылки на GitHub только в самом низу
   описания (правило CurseForge про внешние страницы).
4. Старый файл не удалять: по нему видно, что было раньше, а в мирах он работает дальше.
5. Импорт новой версии **не заменяет** старую: в описании, в релизе и в P-книге один и тот же порядок: включить новую,
   потом удалить старую.
