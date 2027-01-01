# Загрузка Prank Chest на CurseForge (и MCPEDL) — пошагово

Страница уже опубликована (проект 1871047, https://www.curseforge.com/minecraft-bedrock/addons/prank-chest, она же
https://mcpedl.com/prank-chest/). Для новой версии нужен **раздел 7**, а если меняются ещё и описание, картинки или короткая строка —
**раздел 8**: так это делалось для 0.6.3. Что меняется для 0.6.4 — **раздел 9**. Остальное — как страница создавалась.

Всё нужное лежит в этой папке (`store/curseforge/`):

| Файл | Куда |
|---|---|
| `summary.txt` | поле **Summary** |
| `description.md` | поле **Description** (режим **Markdown**) |
| `changelog-v0.6.4.md` | поле **Changelog** при загрузке файла (у прошлых версий — `changelog-v0.5.1.md`, `changelog-v0.5.2.md`, `changelog-v0.6.3.md`) |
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
2026-12-21). Галерея и баннер сняты в настоящей игре (Android в эмуляторе) и собраны скриптом `src/make_store_images.py`:
«что во что» — 2026-12-12 (игра 1.26.70.3, с тех пор там не изменилось ни слова), страницы P-книги и проверка сундука (05, 08 и 13) —
2026-12-30 (игра 1.26.71.1, Prank Chest 0.6.4), всё остальное — 2026-12-29 (игра 1.26.71.1, Prank Chest 0.6.3). Исходные кадры лежат в
`docs/agents/tasks/2026-11-30-client-emulation/artifacts/local/captures/`, папки `store-raw-2026-12-12`, `store-raw-2026-12-29`,
`store-raw-2026-12-29b` и `store-raw-2026-12-30`, и в git не входят. В галерее только кадры настоящей игры, поэтому пометка по правилу «AI Misleading Content Disclosure» не нужна.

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
- **Issues**: `https://github.com/kvadrage/minecraft-prank-chest/issues`. Вкладка ведёт на старый сайт
  (`legacy.curseforge.com/minecraft-bedrock/addons/prank-chest/settings/issues`), там Issue Tracker → External. Включено 2026-12-30 по слову
  владельца, до этого стояло **None**; вкладка Issues на странице проекта ведёт на GitHub (проверено без входа).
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

Вкладка **Media** (раньше Images). Первые 20 уходят на MCPEDL. Так галерея выглядит с 2026-12-29 (версия 0.6.3); первыми стоят те,
по которым всё ясно без слов. Title вписывается при загрузке. Адрес картинки —
`https://media.forgecdn.net/attachments/<номер>/<имя файла без .png>-png.png`; на него ссылаются и описание, и MCPEDL, поэтому у
картинки, которую загрузили заново, адрес другой, и описание надо править вместе с ней.

| # | Файл | Номер | Title |
|---|---|---|---|
| 1 | `gallery-02-chomper.png` | 2546/659 | P-Chomper bites whoever taps it. Tap again, and it opens. |
| 2 | `gallery-01-before-after.png` | 2546/675 | P-Chest: before and 50 seconds later. The bread didn't make it. |
| 3 | `gallery-03-eye.png` | 2546/678 | It peeps out when nobody is looking. Turn around, and it's gone. |
| 4 | `gallery-12-shuffler.png` | 2546/694 | P-Shuffler: same ten stacks, new places. See the face? |
| 5 | `gallery-11-four-chests.png` | 2546/697 | A P-Chest, a P-Chomper, a P-Shuffler and a normal one. Which is which? |
| 6 | `gallery-08-chest-check.png` | 2546/700 | Operators: tap a chest with the book to see which one it is |
| 7 | `gallery-09-recipe.png` | 2546/705 | One recipe, three chests: redstone dust, a bone or a stick in the middle |
| 8 | `gallery-05-pbook.png` | 2546/708 | The P-Book has a page for each chest |
| 9 | `gallery-13-take.png` | 2546/709 | In Creative the book hands you the chest: tap Take |
| 10 | `gallery-06-what-becomes-what.png` | 2389/153 | The book says what becomes what, and what vanishes |
| 11 | `mcpedl-banner-720x340.png` | 2546/714 | **MCPEDL** (ровно так, иначе синхронизация не подхватит баннер) |

Порядок меняют кнопкой **Reorder**: карточку выбрать, пробел, стрелки, пробел. Сразу после загрузки в этом окне старый список, без новых
картинок: сначала перезагрузить страницу. Звёздочка у картинки ставит её над описанием.

## 4. MCPEDL

1. mcpedl.com → свой профиль → **Connected Accounts** → привязать CurseForge.
2. Ничего больше загружать на MCPEDL не нужно: после одобрения первого файла на CurseForge
   страница появится там сама, с пометкой «Published on CurseForge». Дальнейшие обновления
   синхронизируются автоматически: файл 0.5.2 и его список изменений («Latest changes») появились там за несколько минут,
   описание в ту ночь ещё оставалось старым; описание 0.6.3 пришло туда через шесть с половиной часов после последней правки. Галерею и баннер MCPEDL берёт прямо с адресов CurseForge: 2026-12-29 они сменились там
   через несколько минут, ещё до одобрения файла, а сам файл появился через минуту после одобрения.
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
- Второе место, на которое могут показать, — правила о файлах, *Code and File Safety Policy*
  (https://support.curseforge.com/support/solutions/articles/9000305672-code-and-file-safety-policy, редакция 16 декабря 2026): поведение
  должно совпадать с описанием, в файле не должно быть отладочных команд (с 0.6.3 остался
  только выключатель журнала, который могли включить прошлые версии: `/scriptevent prankchest:debug off`), и аддон не должен «transfer, drop or destroy the
  player's in-game currency or items without the player's action». Готовый ответ: *"A P-Chest only changes what somebody puts into it, or
  what their own hopper delivers. The page says so in its first lines, and so does the book in the game. The P-Chomper takes no health and no
  items: it pushes whoever taps it back a step or two, never off an edge or into lava. The P-Shuffler only moves things around inside
  its own chest. Operators can switch each of the three off in the P-Book. Only the world's owner or a server admin can add the pack. 0.6.3, with the same
  three chests, was approved in December 2026."*

## 6. По желанию

- **Reward Program** (деньги за популярность): нужен 2FA и переключатель «I want to join the
  Author Rewards Program». Сначала проверьте, какой способ выплаты доступен в вашей стране
  (PayPal, Payoneer, подарочные карты). Для нишевого аддона доход, скорее всего, около нуля.
- **Видео** 20–30 секунд на YouTube — вставить в описание (видео разрешены, ссылки на
  скачивание — нет).
- **Тексты страницы** проверены 2026-12-12 и ещё раз 2026-12-29 на правдивость и на правило Anti-Griefing. Не возвращайте фразы,
  которые обещают, что P-сундук никто не отличит: операторы отличают его книгой и `/prankchest:scan`.
- **Planet Minecraft** — второй канал: раздел Mods, тег Bedrock; текст и картинки те же.

## 7. Следующие версии

1. Версию поднять везде (манифесты, имена и описания паков, `main.js`, `package.json`): сборка сверяет сама. Файл с
   тем же номером игра не примет.
2. Вкладка **Files** → **Upload File**: `PrankChest-v<версия>.mcaddon` из релиза на GitHub, Display Name
   `Prank Chest <версия>`, Release Type **Release**, Supported Versions — от **1.21.100** до самой новой в списке,
   Changelog — `changelog-v<версия>.md`.
3. Для 0.5.2 ещё: **Description** заменить целиком на `description.md` (теперь только английский, со списком языков и
   порядком обновления), **Avatar** — на `images/avatar-400x400.png`. Файл ждёт модерации (первый ждал
   три дня, 0.5.2 — пять минут, 0.6.3 — семь), и всё это время скачивается старая версия, поэтому новое в описании помечено словами
   «from 0.5.2 on». Ссылки на GitHub только в самом низу
   описания (правило CurseForge про внешние страницы).
4. Старый файл не удалять: по нему видно, что было раньше, а в мирах он работает дальше.
5. Импорт новой версии **не заменяет** старую: в описании, в релизе и в P-книге один и тот же порядок: включить новую,
   потом удалить старую.
6. Форма загрузки берёт версии игры и Release Type из прошлого файла. Проверить, не появилась ли в списке версия новее (2026-12-29 самой
   новой была 26.70), а Display Name и Changelog вписать заново.
7. Одобрение видно и без входа, в открытом списке файлов:
   `https://www.curseforge.com/api/v1/mods/1871047/files?pageIndex=0&pageSize=5&sort=dateCreated&sortDescending=true&removeAlphas=true`. Ответы
   этого адреса несколько минут лежат в кэше; с другим `pageSize` приходит свежий.
8. Описание CurseForge при сохранении оформляет по-своему: `- ` становится `*   `, `1. ` — `1.  `, `*…*` — `_…_`. Слова те же, но сумма
   текста уже другая, поэтому сверять построчно или на публичной странице.

## 8. Версия 0.6.3: два новых сундука

**Сделано 2026-12-29 по слову владельца**, после релиза `v0.6.3` на GitHub (шаг 3 — только посмотрел, см. раздел 1). Файл одобрен через семь минут,
номер 10728185. Шаг 7 — 2026-12-30 в 02:19, как только MCPEDL показал новое описание (вечером там был уже новый файл, список изменений и
баннер, но ещё старое описание).

Порядок такой: картинки, описание, файл. Модератор сверяет файл с описанием, поэтому к его приходу на странице уже должны стоять новые
сундуки. А чтобы страница не врала игрокам, пока скачивается ещё 0.5.2, в описание на это время добавляется одна строка (шаг 2).

1. **Images**: загрузить новые картинки из раздела 8.1 в порядке раздела 3. Старые пока не удалять: на три из них (01, 04, 05)
   ссылается нынешнее описание, а MCPEDL картинки не копирует, показывает их прямо с адресов CurseForge. Старому баннеру дать другое
   название (`old banner`), новый загрузить как `MCPEDL`. Двух картинок с названием `MCPEDL` сразу быть не должно.
2. **Description** (режим Markdown) заменить целиком на `description.md`. В нём шесть картинок, у каждой в адресе стоит `@@`: вписать
   туда адреса только что загруженных. Именно новых: сейчас в галерее по две картинки 01, 05 и 09 с одинаковыми именами файлов. Ни
   одного `@@` на странице остаться не должно. Настоящие адреса записать и в `description.md` в репозитории. Самой первой строкой, только
   на время проверки: `*The P-Chomper and the P-Shuffler come with 0.6.3. If the newest file here is still 0.5.2, 0.6.3 is being
   reviewed. In 0.5.2 you find the P-Chest in the Creative inventory: type P- into the search.*`
3. **Issues** (ссылки проекта): проверить, что там стоит `https://github.com/kvadrage/minecraft-prank-chest/issues`.
4. **Files → Upload File**: `PrankChest-v0.6.3.mcaddon`, **скачанный из релиза на GitHub** (сверить sha256), Display Name
   `Prank Chest 0.6.3`, Release Type **Release**, Supported Versions — всё от **1.21.100** до самой новой, Changelog —
   `changelog-v0.6.3.md`.
5. Когда файл одобрен: убрать из описания строку из шага 2 и поставить новую **Summary** из `summary.txt` (раньше нельзя: её показывают в
   поиске, а скачивается ещё 0.5.2; старая верна и для 0.6.3).
6. Проверить страницу без входа в аккаунт: описание, все шесть картинок, файл 0.6.3 первым, скачивается, sha256 тот же. Через несколько
   минут то же на mcpedl.com; описание там обновляется позже файла.
7. Старые картинки и старый баннер (список в 8.1) удалить только тогда, когда mcpedl.com показывает новое описание и новый баннер. Раньше
   нельзя: старое описание ссылается на три из них, и на их месте могут остаться дыры. В галерее MCPEDL старые картинки видны, пока они
   есть на CurseForge. Когда всё удалено, из адресов `attachments/2389/…` там остаётся один, `153` (картинка 06). Звёздочку со старой 01
   перенести на новую. Сначала записать, что лежит по старым адресам, и сравнить с копиями в истории репозитория (`git show
   v0.5.2:store/curseforge/images/…`; у CurseForge другой файл, но те же пиксели). Удалять можно вместе: отметить картинки галочками, появится
   кнопка **Delete (n)**. Консоль ответила ошибкой («There was an error when deleting the image»), хотя исчезли все семь: верить не
   сообщению, а галерее после перезагрузки страницы. Адреса удалённых картинок продолжали отвечать (сразу после удаления, на узлах CDN в шести странах,
   в том числе там, где картинки ещё не было в кэше), поэтому дыр на MCPEDL не появилось. Зато сам MCPEDL запутался: семь удалений сразу
   дали ему несколько снимков галереи, и последним записался старый, с четырьмя удалёнными картинками. Помогло одно спокойное изменение:
   в **Reorder** поменять местами две последние картинки, сохранить, через две минуты вернуть. Звёздочка такого действия не имеет.

### 8.1. Что меняется в галерее

| | Файлы (названия — в разделе 3) |
|---|---|
| Остаётся как есть | `gallery-06-what-becomes-what.png`, но с новым названием |
| Новые | `gallery-02-chomper.png`, `gallery-03-eye.png`, `gallery-12-shuffler.png`, `gallery-11-four-chests.png`, `gallery-13-take.png` |
| Новый снимок вместо старого с тем же именем | `gallery-01-before-after.png`, `gallery-05-pbook.png`, `gallery-08-chest-check.png`, `gallery-09-recipe.png` |
| Баннер | `mcpedl-banner-720x340.png`: сначала переименовать старый (`old banner`; если консоль не даёт, удалить его прямо перед этим), потом загрузить новый под названием `MCPEDL` |
| Удалить в самом конце (шаг 7) | старый баннер, старые 01, 05, 08, 09, `gallery-04-which-one.png` («Which one is the prank chest?»: теперь их три, вместо неё четыре сундука в ряд), `gallery-07-delay.png` и `gallery-10-creative.png` (их содержание есть в тексте) |

## 9. Версия 0.6.4: P-кусака кусает каждый раз, у P-сундука появился выключатель

Ещё не сделано: всё это только по слову владельца и после релиза на GitHub. Баннер, Summary и название остаются.

**Три картинки меняются**, на них страницы P-книги из 0.6.3: `gallery-13-take.png` (кость на 20 минут, блок сверху) и `gallery-08-chest-check.png` («P-chompers leave
you alone for another 13 min») показывают старое правило укуса, на `gallery-05-pbook.png` в заголовке книги стоит номер 0.6.3. Новые сняты
на 0.6.4, номер версии теперь обрезан. Названия картинок (раздел 3) остаются. На 08 и 13 описание не ссылается, на 05 ссылается (раздел «The P-Book»).

Порядок как для 0.6.3: картинки, описание, файл. Модератор сверяет файл с описанием, а в старом сказано, что у P-сундука выключателя нет.

1. **Media**: загрузить три новые картинки с теми же названиями, кнопкой Reorder поставить их на места старых (6, 8 и 9), старые три — в самый конец. Вписать
   новые номера в раздел 3, а новый адрес картинки 05 — в `description.md` и в обе страницы в папке выпуска (`page-review.md`, `page-final.md`).
2. **Description** заменить целиком на `description.md`. Меняются восемь мест: адрес картинки 05; на чём проверено (номер версии); три строки о P-кусаке (кусает при каждом
   касании закрытого, по любой половине; сундук сверху не в счёт; кость); строка про выключатели в части о P-книге; ссылка на порядок
   обновления; как убрать аддон на время. Самой первой строкой, только на время проверки:
   `*Since 0.6.4 the P-Chomper bites every time, and P-Chests can be switched off too. If the newest file here is still 0.6.3, 0.6.4 is being reviewed.*`
3. **Files → Upload File**: `PrankChest-v0.6.4.mcaddon`, скачанный из релиза на GitHub (сверить sha256), Display Name `Prank Chest 0.6.4`,
   Release Type **Release**, Supported Versions — от **1.21.100** до самой новой, Changelog — `changelog-v0.6.4.md`.
4. Когда файл одобрен: убрать из описания строку из шага 2.
5. Проверить страницу без входа: текст, адреса картинок в описании (`store_check.py final` в папке выпуска сравнивает и то и другое), файл, sha256. Потом
   mcpedl.com: файл там появляется за минуты, описание через несколько часов после последней правки.
6. Старые 05, 08 и 13 удалить, все три сразу, только тогда, когда новое описание показывает и mcpedl.com (у картинки «The P-Book's first page» там новый номер): до этого оно
   ссылается на старую 05. Если после удаления MCPEDL покажет старую галерею, помогает приём из раздела 8, шаг 7 (Reorder туда и через две минуты обратно).
