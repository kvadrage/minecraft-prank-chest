# Загрузка Prank Chest на CurseForge (и MCPEDL) — пошагово

Всё нужное лежит в этой папке (`store/curseforge/`):

| Файл | Куда |
|---|---|
| `summary.txt` | поле **Summary** |
| `description.md` | поле **Description** (режим **Markdown**) |
| `changelog-v0.5.1.md` | поле **Changelog** при загрузке файла |
| `images/avatar-400x400.png` | **Avatar / Logo** |
| `images/gallery-*.png` | вкладка **Images** |
| `images/mcpedl-banner-720x340.png` | вкладка **Images**, название картинки строго `MCPEDL` |
| `screenshots-todo.md` | какие скриншоты снять в игре перед загрузкой |

Файл аддона: `PrankChest-v0.5.1.mcaddon` — из пре-релиза
https://github.com/kvadrage/minecraft-prank-chest/releases/tag/v0.5.1-beta (или `dist/` после `npm run build`).
Ссылка `/releases/latest` пре-релизы пропускает и ведёт на v0.4.0. Для игр 1.21.50–1.21.9x можно отдельным файлом
выложить `PrankChest-v0.4.0.mcaddon` (релиз https://github.com/kvadrage/minecraft-prank-chest/releases/tag/v0.4.0) с
версиями только 1.21.50–1.21.90.

## 0. До начала (10–15 минут в игре)

Снять 3–6 скриншотов по `screenshots-todo.md`. Без них MCPEDL может не принять страницу,
да и на CurseForge настоящие кадры игры важнее любой инфографики.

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
| Display Name | `Prank Chest 0.5.1 (beta)` (после бета-теста — `Prank Chest 0.5.1`) |
| Release Type | **Beta**, пока идёт бета-тест; потом **Release** |
| Supported Versions | все от **1.21.100** до **26.70** (проверено на 1.26.13, 1.26.66 и 1.26.70 — в том числе в настоящей игре Android 1.26.70.3; на 1.21.100 — запуск и базовые проверки). Ниже 1.21.100 v0.5 не загружается (Script API 2.1.0) |
| Changelog | вставить `changelog-v0.5.1.md` |
| Related Projects | ничего |
| Release Options | публиковать автоматически после модерации |

## 3. Картинки

Вкладка **Images** — в таком порядке (первые 20 уйдут на MCPEDL):
1. скриншот «До» (обложка), 2. «После»,
3. `gallery-1-how-it-works.png`, 4. `gallery-2-what-becomes-what.png`, 5. `gallery-3-read-first.png`,
6. рецепт, креатив, «найди отличие»,
7. `mcpedl-banner-720x340.png` — **Title: `MCPEDL`** (ровно так, иначе не сработает).

Подписи — по-английски, коротко. Инфографика уже подписана «Illustration, not a game
screenshot», а в конце описания сказано, что иконка нарисована с помощью ИИ — это требование
CurseForge про ИИ-картинки (AI Misleading Content Disclosure).

## 4. MCPEDL

1. mcpedl.com → свой профиль → **Connected Accounts** → привязать CurseForge.
2. Ничего больше загружать на MCPEDL не нужно: после одобрения первого файла на CurseForge
   страница появится там сама, с пометкой «Published on CurseForge». Дальнейшие обновления
   синхронизируются автоматически.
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
- **Planet Minecraft** — второй канал: раздел Mods, тег Bedrock; текст и картинки те же.

## 7. Следующие версии

Новая версия = новый файл на CurseForge с changelog (без изменений не перезаливать). Версию в
манифестах обязательно поднимать — иначе игра не заменит старый пак при импорте.
