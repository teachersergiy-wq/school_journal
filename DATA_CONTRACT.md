# DATA_CONTRACT.md — контракт даних «Шкільний журнал» (T-013, T-081)

Статус документа: **v1.4 ACCEPTED (2026-12-19).** Запропоновано Claude 2026-12-19, підтверджено власником 2026-12-19. v1.3 ACCEPTED (2026-12-10). v1.2 ACCEPTED (2026-11-29, разом із типовими рішеннями O-1…O-5). v1.1 ACCEPTED (2026-11-21). v0 ACCEPTED (2026-11-01).
Область: етап 1 — класний журнал оцінок **і щоденна робота вчителя** (розклад, розклад дзвінків, тематичний план, навігація). Відвідуваність як окремий облік і харчування (етап 2) — PLANNED, тут не описуються.
Виконавець схеми: Grok (папка `supabase/`). Зміни контракту — лише через Claude і власника.

> Примітка: v1.4 переводить у статус «реалізовано» все, що описувала v1.3 як пропозицію (розділи 4.6, 4.16, 4.19, 4.20, функції `get_journal_sequence`, `generate_lessons`): з T-072 по T-078 усе це застосовано на живій базі (`jhvlgjjpwtxpxmshdqza`) і перевірено звіркою зі схемою через Supabase-інтеграцію 2026-12-19. v1.4 також фіксує рішення власника D5–D8 (`DECISIONS.md`), ухвалені після v1.3, і одну технічну деталь, якої не було в жодній картці завдання, але яка є в живій базі: стовпець `lessons.status_from_override`.

## Що змінилося у v1.4 (стисло)

1. Розділ 4.6 `lessons`: знято позначку «не реалізовано»; описано фактичний стан (застосовано T-072, T-073, T-091, T-092, T-094, T-078), додано стовпці `other_teacher_name` (T-094) і технічний `status_from_override` (T-078).
2. Розділ 4.16 `lesson_plan_items`: знято «не реалізовано» (T-073); додано `effective_topic`, `save_lesson_plan`.
3. Розділи 4.19–4.20 `day_overrides`/`day_override_entries`, `bell_day_exceptions`/`bell_day_exception_slots`: знято «не реалізовано» (T-078); схему звірено з живою базою.
4. Розділ 5: додано права виконання нових функцій (`get_journal_sequence`, `generate_lessons`, `generate_lessons_preview`, `get_bell_schedule`, `copy_standard_day`, `add_substitution_lesson`, `set_lesson_replaced`, звіти заміщень, `sync_held_lessons`, `mark_lesson_held`) — усі `security invoker`, виконання лише для `authenticated`, `anon` без доступу (перевірено 2026-12-19).
5. Розділ 6: оновлено запити 7–10 під реальні сигнатури `get_day_schedule`/`get_week_schedule`/`get_journal_sequence`/`generate_lessons`; додано запити 12–14 (прев'ю генерації, звіти заміщень, ефективний розклад дзвінків дати).
6. Розділ 9: T-072–T-078 перенесено з «не реалізовано» у «реалізовано й застосовано», з датами й номерами PR/міграцій.
7. Розділ 10: 10.3 уточнено рішенням D5 (слот vs наскрізний номер — два різні показники); 10.4 переписано за D7 і D8 (тема додаткового уроку вводиться вручну й не зсуває план; перемикання `extra ↔ regular`; для звичайного планового уроку введений текст перемагає тему плану-дефолт); додано 10.6 (правило «проведено», D6.6) і 10.7 (заміни/заступництво, D6.1–D6.5).
8. Розділ 11: O-3 позначено реалізованим (T-091); O-5 уточнено — ім'я колеги тепер структурний стовпець `other_teacher_name` (D6.5), `note` лишається вільним текстом.
9. Розділ 1: додано рядки 20–23 для рішень D5–D8.
10. Правил даних самих по собі (розділи 1–3, 7, 8, 12) не змінено; змінено лише те, що вище.

## Що змінилося у v1.3 (стисло)

1. Розділ 0: живу базу перенесено на новий проєкт Supabase (старий недоступний). Оновлено ідентифікатор проєкту й регіон.
2. Розділи 4.12–4.14 (`terms`, `bell_slots`, `calendar_days`): **реалізовано** міграцією T-070 і застосовано до нової бази (2026-12-06). Спершу таблиці були порожні; після seed (S8) містять демо-дані.
3. Розділ 9: оновлено стан готовності.
4. Новий розділ 12: журнал перенесення на новий проєкт, пропущені міграції, уточнення власника (закрито 2026-12-10).
5. Правил даних, прав доступу й обчислень (розділи 1–3, 5–8, 10, 11) не змінено.
6. Розділи 9 і 12.2 узгоджено з журналом перенесення (`MIGRATION_TO_NEW_SUPABASE.md` в AI_CONTEXT_HUB): кроки S0–S12 виконано, перенесення завершено, додано виправлення T-023C.
7. Розділ 4.15 (`schedule_entries`) і функції `get_day_schedule`, `get_week_schedule` **реалізовано** міграцією T-071 і застосовано до живої бази (2026-12-08). Розділи 4.15, 5, 6, 9, 12.2 оновлено; правил даних не змінено.
8. Підтвердження v1.3 власником (2026-12-10): статус ACCEPTED; закрито уточнення розділу 12.3; O-3 підтверджено варіантом (а) — тригер у базі (розділи 4.8, 11).

## Що змінилося у v1.2 (стисло)

1. Розділ 4.11: оцінка «у журнал» (`in_journal`) і дві функції вибору — застосовано до живої бази (T-069, 2026-11-28).
2. Нові довідники: семестри, розклад дзвінків, календар неробочих днів (4.12–4.14).
3. Постійний тижневий розклад з датами дії (4.15) і винятки на дату: «день-заміна» та скорочені дзвінки (4.19–4.20).
4. Уроки: статус, вид, тип (самостійна/контрольна), посилання на пункт плану (4.6).
5. Тематичний план журналу (4.16) і правила зсуву тем (розділ 10).
6. Наскрізний номер уроку як обчислюваний показник (розділ 10).
7. Функції-розв'язувачі: розклад дня, тижня, послідовність уроків; створення уроків на семестр (розділ 6, 10).
8. Нові рішення власника в розділі 1 (рядки 9–16) і відповіді Q6–Q12 у розділі 8.

## 0. Рамки

- Supabase Free, жодних платних функцій. **Поточний проєкт:** ref `jhvlgjjpwtxpxmshdqza`, регіон eu-west-2, створено 2026-12-06 (перенесення, див. розділ 12). Попередній проєкт (створено 2026-11-01, eu-central-1) недоступний і не використовується.
- Репозиторій у `supabase/` містить лише схему, політики, синтетичний seed. Жодних ключів, паролів, service-role, реальних даних. Репозиторій `school_journal` — **PUBLIC** (підтверджено власником 2026-12-10, див. розділ 12.3).
- URL Supabase і публічний (anon) ключ вважаються відкритими за задумом; безпека тримається на RLS, вимкненій публічній реєстрації (T-007) і міграції T-023A. Вхід лише для акаунтів, створених власником.
- У всіх таблицях `public` увімкнено RLS. Без політики доступу немає.
- Ідентифікатори: `uuid` (default `gen_random_uuid()`), часові мітки `timestamptz` (`created_at`, `updated_at`).
- Мова значень enum: англійські коди в БД, українські підписи в застосунку.
- Права на функції: кожна нова функція — явний `revoke all … from public, anon`, далі рівно потрібні `grant` (PUBLIC має EXECUTE глобально). Нові таблиці — явні `grant`, RLS і політики `TO authenticated`.
- Data API віддає не більше 1000 рядків за запит: великі вибірки (таблиця журналу) клієнт розбиває за діапазоном дат.

## 1. Рішення власника, закладені в контракт

| # | Рішення | Статус |
|---|---|---|
| 1 | Відсутність («н») ставить учитель на уроці в журналі; щоденна відвідуваність для харчування окрема (варіант А) | ACCEPTED |
| 2 | Домашнє завдання: три рівні — виконано / частково / не виконано | ACCEPTED |
| 3 | Зошит і підручник — два окремі показники | ACCEPTED |
| 4 | Поведінка — список позначок (кілька на учня на уроці); стартовий перелік 6, з можливістю додавання | ACCEPTED |
| 5 | Вихід з класу — поки лише причина (без тривалості) | ACCEPTED |
| 6 | Оцінка і «н» — у вікні уроку | ACCEPTED |
| 7 | Колонки ГР1–ГР3 скасовано | ACCEPTED |
| 8 | Вибір «предмет/клас» відкриває журнал цього предмета цього класу; вибір дати відкриває вікно уроку | ACCEPTED |
| 9 | Уроки створюються наперед на весь семестр із тижневого розкладу (2026-11-21) | ACCEPTED |
| 10 | Один розклад дзвінків на семестр, однаковий для всіх днів тижня; виняток на конкретну дату (скорочені уроки) не змінює загальний розклад (2026-11-23) | ACCEPTED |
| 11 | Періоди — лише семестри; канікули всередині семестру й між семестрами обробляє таблиця неробочих днів, на ці дні уроки не створюються (2026-11-21/23) | ACCEPTED |
| 12 | Скасований і замінений урок не входять у наскрізний номер і не споживають тему плану (2026-11-21/23) | ACCEPTED |
| 13 | Оцінку «у журнал» (клітинка) обирає лише вчитель; може не обрати нічого. Автоматичного вибору немає (2026-11-23) | ACCEPTED |
| 14 | Відсутній учень не може мати оцінок за урок, а учня з оцінками не можна позначити відсутнім (правило застосунку; закріплення тригером у базі — рішення власника 2026-12-10, див. O-3) (2026-11-23) | ACCEPTED |
| 15 | Заміна і додатковий урок змінюють тематичний план так, як описано в розділі 10; заміна за іншого вчителя пишеться в журнал «клас + предмет» під ім'ям власника, з власною темою, поза планом (2026-11-23) | ACCEPTED |
| 16 | Дати самостійних і контрольних робіт виділяються в журналі (жовті колонки); це тип уроку (2026-11-21) | ACCEPTED |
| 17 | Підгруп класу немає: два журнали одного класу не можуть мати однакові день тижня й слот із перетином дат дії (O-1) (2026-12-08) | ACCEPTED, реалізовано в T-071 |
| 18 | Власник бачить розклад усіх вчителів або обирає одного (параметр `p_teacher_id`); вчитель бачить лише свій розклад (2026-12-08) | ACCEPTED, реалізовано в T-071 |
| 19 | Запис розкладу в слоті, для якого немає рядка в розкладі дзвінків, усе одно показується в `get_day_schedule`/`get_week_schedule`, але з порожнім часом початку й кінця (2026-12-08) | ACCEPTED, реалізовано в T-071 |
| 20 | Два різні номери уроку: слот за розкладом дзвінків (`lessons.lesson_number`, завжди) і наскрізний номер «№N» (обчислюваний, лише для `regular` у статусі `planned`/`held`, окремо на кожен журнал) — D5 (2026-12-12) | ACCEPTED, реалізовано в T-092 |
| 21 | Урок стає `held` автоматично, коли його час уже минув і є хоч одна позначка/оцінка/запис учня; ручна кнопка «Позначити проведеним» лишається для уроків без позначок — D6.6 (2026-12-12) | ACCEPTED, реалізовано в T-094 (`sync_held_lessons`) |
| 22 | Тема додаткового уроку (`kind = extra`) вводиться вручну, не бере наступну тему плану і не зсуває теми — D7 §1 (2026-12-12) | ACCEPTED, реалізовано в T-094 |
| 23 | Тема звичайного планового уроку: введений вчителем текст завжди перемагає тему плану; тема плану показується лише як дефолт, поки поле порожнє, і для проведеного уроку, і після перемикання `extra → regular` — D8, уточнює D7 §I.2 (2026-12-13) | ACCEPTED, реалізовано в T-093/T-094 |

## 2. Сутності й зв'язки

```
auth.users 1─1 profiles
classes 1─N students
subjects, classes, profiles(teacher) ─► journals   (journal = предмет + клас + вчитель + навчальний рік)
journals 1─N lessons
lessons 1─N lesson_records            (по одному на учня)
lesson_records M─N behavior_marks     (через lesson_record_behavior)
lesson_records 1─N lesson_exits
lessons 1─N assessments ◄─N students  (оцінки за урок; одна може бути in_journal)

terms 1─N bell_slots                   (розклад дзвінків семестру)
calendar_days                          (неробочі дні)
journals 1─N schedule_entries          (постійний тижневий розклад, дати дії)
journals 1─N lesson_plan_items         (тематичний план семестру)
lesson_plan_items 1─0..1 lessons       (пункт плану зафіксовано за проведеним уроком)
profiles 1─N day_overrides 1─N day_override_entries   («день-заміна»)
bell_day_exceptions 1─N bell_day_exception_slots      (скорочені дзвінки на дату)

lessons(control) 1─N topic_marks ◄─N students          (ручні «Зошит»/«Повед.»/«Д/З»/«Тема», перескладання; T-105)
journals 1─N summary_marks ◄─N students                (I/II семестр, Рік — ручні; T-105)
profiles 1─N grade_formulas                            (формули підсумкових колонок за вчителем; T-105, ПРОПОНУЄТЬСЯ)
```

Cardinality: учень належить одному класу (`students.class_id`; перехід між роками — окреме рішення, Q3). Вчитель веде кілька журналів. Один урок — один журнал. Один вчитель на журнал (Q5).

## 3. Ролі

- `owner` (власник/адміністратор): керує довідниками (класи, учні, предмети, позначки поведінки, семестри, розклад дзвінків, календар), бачить усе.
- `teacher`: працює лише зі своїми журналами (`journals.teacher_id = auth.uid()`), своїм розкладом, планами й винятками.
- Інших ролей на етапі 1 немає (учні/батьки без доступу). Анонімний доступ заборонено.

Зараз існує лише один обліковий запис, owner. Роль teacher підготовлена, але неактивна (T-050): акаунтів вчителів немає. Застосунок ніколи не фільтрує дані за вчителем чи роллю: доступ обмежує лише база (RLS). Допоміжні функції RLS живуть у схемі `private`, яка не відкрита в Data API. Єдиний виняток із правила «у anon нічого немає» — схема `ops` і функція `ops.keepalive()` (T-006).

Призначення ролі: тригер `handle_new_user` створює профіль із роллю `teacher` за замовчуванням; роль `owner` призначається лише через SQL (див. розділ 12.2, крок S7; спосіб підтверджено власником 2026-12-10). Клієнт не може змінити роль.

## 4. Таблиці

Позначення: **NN** — обов'язкове, **NULL** — необов'язкове.

### 4.1 profiles
| поле | тип | |
|---|---|---|
| id | uuid PK, FK → auth.users | NN |
| display_name | text | NN |
| role | enum `app_role` (`owner`,`teacher`) | NN |

### 4.2 classes
| id | uuid PK | NN |
| grade | smallint, 1–11 | NN |
| letter | text, 1 символ (наприклад «А») | NULL |
| school_year | smallint (рік початку, наприклад 2026) | NN |
Унікальність: (grade, letter, school_year).

### 4.3 students
| id | uuid PK | NN |
| class_id | FK → classes | NN |
| full_name | text (лише вигадані дані!) | NN |
| is_active | boolean default true | NN |

### 4.4 subjects
| id | uuid PK | NN |
| name | text unique | NN |

### 4.5 journals
| id | uuid PK | NN |
| class_id | FK → classes | NN |
| subject_id | FK → subjects | NN |
| teacher_id | FK → profiles | NN |
Унікальність: (class_id, subject_id, teacher_id) — рішення власника 2026-11-16 (T-014). Кожен журнал має одного вчителя, але для одного класу й предмета можуть існувати журнали різних вчителів; поки є лише власник, це один журнал. Інтерфейс вибору журналу має показувати ім'я вчителя, коли для пари клас + предмет видно більше одного журналу (T-050). Навчальний рік береться з класу.

### 4.6 lessons **(реалізовано: T-072, T-073, T-091, T-092, T-094, T-078; звірено з живою базою 2026-12-19; стовпець `control_weight` — T-105, ПРОПОНУЄТЬСЯ)**
| поле | тип | |
|---|---|---|
| id | uuid PK | NN |
| journal_id | FK → journals, on delete cascade | NN |
| lesson_date | date | NN |
| lesson_number | smallint default 1, 1–10; **це номер уроку в розкладі дня (слот)** | NN |
| topic | text; **фактична тема**: фіксується, коли урок проведено, або введена вчителем вручну (D8 — для планового уроку введений текст перемагає тему плану) | NULL |
| status | enum `lesson_status`: `planned`, `held`, `cancelled`, `replaced` | NN, default `planned` |
| kind | enum `lesson_kind`: `regular`, `extra`, `substitution` | NN, default `regular` |
| work_type | enum `work_type`: `independent`, `control`; NULL — звичайний урок | NULL |
| plan_item_id | FK → lesson_plan_items, on delete set null | NULL |
| note | text; вільна примітка | NULL |
| other_teacher_name | text, 1–120 символів після trim; NN лише коли `kind = 'substitution'` (D6.5, T-094) | NULL |
| status_from_override | boolean, default false (T-078, технічне поле) | NN |
| control_weight | numeric(3,1), > 0; має сенс лише коли `work_type = 'control'` (T-105, ПРОПОНУЄТЬСЯ) | NULL |

Унікальність: (journal_id, lesson_date, lesson_number).

- `planned` — запланований із розкладу, ще не проведений. `held` — проведений (ручною кнопкою або автоматично, D6.6, функція `sync_held_lessons`). `cancelled` — скасований. `replaced` — вчителя замінив інший вчитель (слот вільний, видимий як історія).
- `kind`: `regular` — із постійного розкладу, бере наскрізний номер і пункт плану за позицією; `extra` — додатковий урок цього ж журналу, тема вводиться вручну й **не** зсуває план (D7 §1); `substitution` — урок, який власник веде за іншого вчителя (власна тема, поза планом, `other_teacher_name` обов'язкове).
- `work_type` визначає жовте виділення колонки в журналі. Може бути задано вручну в вікні уроку або успадковано з пункту плану.
- `other_teacher_name` (T-094): для `substitution` — колега, якого власник замінив (обов'язково); для `replaced` — колега, який замінив власника (необов'язково, якщо ще невідомо). Обмеження в базі: `lessons_substitution_requires_name`, `lessons_other_teacher_name_ctx`, `lessons_other_teacher_name_len` (перевірено в живій базі 2026-12-19).
- `status_from_override` (T-078): технічний прапорець, що показує, чи поточні `status = cancelled`/`replaced` виставлено **автоматично** функцією `generate_lessons` з запису `day_override_entries.state`, а не вручну (`set_lesson_replaced` або майбутня ручна кнопка «скасувати»). Призначення: коли `day_override` на дату видаляється або змінюється, `generate_lessons` повертає в `planned` лише ті уроки, чий `cancelled`/`replaced` походить від самого оверайда (`status_from_override = true`); урок, скасований чи замінений вручну (`status_from_override = false`), автоматична генерація ніколи не чіпає. Прапорець не входить ні в яку картку завдання дослівно — зафіксований за фактичним станом бази (T-081).
- `control_weight` (T-105, ПРОПОНУЄТЬСЯ, розділ 14): вага контрольної роботи у формулі «сер.» для теми, яку завершує цей урок. NULL означає типову вагу 1.5 (застосунок підставляє дефолт, у базі не дублюється). Стовпець має сенс лише коли `work_type = 'control'`; обмеження `lessons_control_weight_requires_control` не дозволяє значення для інших типів.
- Тема запланованого `regular`-уроку: якщо `topic` порожній — показується тема плану за позицією (`effective_topic`, це лише дефолт); якщо вчитель ввів текст — показується він, і так лишається й після перемикання `extra → regular` (D8). `mark_lesson_held`/`sync_held_lessons` ніколи не перезаписують уже введену тему.
- Уроки створюються з ефективного розкладу на весь семестр функцією `generate_lessons` (розділ 10) і вручну («Додати урок», T-063; «Заміна за колегу», `add_substitution_lesson`, T-094).

### 4.7 behavior_marks (довідник)
| id | uuid PK | NN |
| code | text unique | NN |
| label | text | NN |
| is_positive | boolean | NN |
| is_active | boolean default true | NN |

Стартовий перелік (ACCEPTED, 6 шт.): `disrupts` заважає, `talks` розмовляє, `uses_phone` користується телефоном, `rude` грубість, `active` активна участь, `helps` допомагає іншим. Можливість додавати нові через довідник.

### 4.8 lesson_records (характеристики учня на уроці)
Один рядок на (урок, учень). Відсутність рядка = нічого не позначено.

| поле | тип | значення |
|---|---|---|
| id | uuid PK | NN |
| lesson_id | FK → lessons, cascade | NN |
| student_id | FK → students | NN |
| is_absent | boolean default false | «н» |
| homework | enum `hw_status` | `done`, `partial`, `not_done`; NULL = не позначено |
| has_notebook | boolean | NULL = не позначено |
| has_textbook | boolean | NULL = не позначено |
| not_taking_notes | boolean | не веде записів; NULL = не позначено |
| board_refused | boolean default false | відмова працювати біля дошки (якщо true — оцінка board не ставиться) |
| late_minutes | smallint, 1–90 | NULL = не запізнювався |

Унікальність: (lesson_id, student_id).
Обмеження: якщо `is_absent = true`, то `homework`, `has_notebook`, `has_textbook`, `not_taking_notes`, `board_refused`, `late_minutes` мають бути NULL, а поведінка й виходи для цього рядка не додаються.
**Правило (рішення 14):** відсутній учень не має оцінок за урок; учня з оцінками не можна позначити відсутнім. **Рішення власника 2026-12-10 (O-3, варіант а):** правило закріплене тригером у базі як захист від помилок застосунку — **реалізовано T-091, застосовано 2026-12-11** (тригери `lesson_records_absent_without_assessments`, `assessments_absent_without_assessments`). Застосунок, як і раніше, показує повідомлення «Спочатку видаліть оцінки, потім позначайте учня відсутнім.» першим рівнем захисту; тригер — другим. Див. розділ 11, O-3.

### 4.9 lesson_record_behavior (M:N)
| record_id | FK → lesson_records, cascade | NN |
| mark_id | FK → behavior_marks | NN |
PK: (record_id, mark_id).

### 4.10 lesson_exits (виходи з класу)
| id | uuid PK | NN |
| record_id | FK → lesson_records, cascade | NN |
| reason | enum `exit_reason`: `toilet`,`phone`,`other` | NN |
Кілька виходів на урок дозволено (кілька рядків, у тому числі з однаковою причиною). Тривалість не зберігається (рішення 5).

### 4.11 assessments (оцінки) **(змінено у v1.2: in_journal застосовано 2026-11-28; на новій базі — 2026-12-06)**
| id | uuid PK | NN |
| lesson_id | FK → lessons, cascade | NN |
| student_id | FK → students | NN |
| value | smallint, 1–12 (12-бальна шкала) | NN |
| kind | enum `assessment_kind`: `current`,`independent`,`control`,`thematic`,`board` (порядок значень саме такий) | NN, default `current` |
| in_journal | boolean default false | NN — оцінка, обрана вчителем для клітинки журналу |

Оцінки живуть окремо від `lesson_records`, щоб на одному уроці було кілька оцінок. У вікні уроку відображаються поруч із рядком учня.
Види оцінок: current — поточна; independent — самостійна робота; control — контрольна робота; thematic — тематична (підсумок за тему); board — за відповідь біля дошки. Шкала 1–12 для всіх видів.
Правило (Q4): оцінка `kind = 'board'` і прапорець `board_refused` взаємовиключні (тригер у базі).
**Оцінка «у журнал»:** для пари (урок, учень) не більше однієї оцінки з `in_journal = true` (частковий унікальний індекс); жодної теж допустимо. Автоматичного вибору немає. Вибір і зняття: функції `set_journal_mark(assessment_id)` (атомарно знімає позначку з інших оцінок пари) і `clear_journal_mark(lesson_id, student_id)`. Клітинка журналу показує «н», якщо учень відсутній; інакше позначену оцінку; інакше порожньо.

### 4.12 terms (семестри) **(реалізовано T-070, застосовано 2026-12-06)**
| id | uuid PK | NN |
| school_year | smallint | NN |
| number | smallint, 1–2 | NN |
| name | text | NN |
| starts_on | date | NN |
| ends_on | date, ≥ starts_on | NN |
Унікальність: (school_year, number). Семестри не перетинаються (обмеження виключення на діапазоні дат). Дати між семестрами та канікули всередині — через `calendar_days`.

### 4.13 bell_slots (розклад дзвінків) **(реалізовано T-070, застосовано 2026-12-06)**
| id | uuid PK | NN |
| term_id | FK → terms, cascade | NN |
| slot_number | smallint, 1–10 | NN |
| starts_at | time | NN |
| ends_at | time, > starts_at | NN |
Унікальність: (term_id, slot_number). Один розклад на семестр, однаковий для всіх днів тижня (рішення 10). Номер слота збігається з `lessons.lesson_number`.

### 4.14 calendar_days (неробочі дні) **(реалізовано T-070, застосовано 2026-12-06)**
| day | date PK | NN |
| kind | enum `calendar_day_kind`: `holiday`, `break`, `other` | NN |
| name | text | NULL |
Дні з цієї таблиці виключаються зі створення уроків. Вихідні (субота, неділя) не вносяться, якщо в розкладі на ці дні немає записів.

Права для 4.12–4.14: читання — усі автентифіковані; запис — лише owner (політики `TO authenticated`, anon без доступу).

### 4.15 schedule_entries (постійний тижневий розклад) **(реалізовано T-071, застосовано 2026-12-08)**
| id | uuid PK | NN |
| teacher_id | FK → profiles | NN |
| journal_id | FK → journals, cascade | NN |
| weekday | smallint, 1–7 (ISO: 1 = понеділок) | NN |
| slot_number | smallint, 1–10 | NN |
| room | text | NULL |
| valid_from | date | NN |
| valid_to | date, ≥ valid_from; NULL = без кінця | NULL |

Додатково в базі: `created_at`, `updated_at` (тригер `set_updated_at`).

- Для одного вчителя, дня тижня й слота періоди дії не перетинаються: обмеження виключення `schedule_entries_no_overlap` (gist, розширення `btree_gist` встановлено в схему `extensions`, не в `public`), помилка 23P01.
- `teacher_id` збігається з `journals.teacher_id`: перевіряє тригер `enforce_schedule_teacher_match` (повідомлення «schedule_entries.teacher_id must equal journals.teacher_id»).
- O-1 (два предмети одного класу в одному слоті з перетином дат): тригер `enforce_schedule_class_slot_unique` (security definer, advisory lock проти гонок), помилка 23505 із текстом «O-1». Нового поля `class_id` немає.
- Обидві тригерні функції не мають EXECUTE для anon і authenticated.
- Зміна розкладу з певної дати: старий запис закривається (`valid_to`), новий відкривається. Минулі дні лишаються за старим розкладом.
- Час уроку визначається не тут, а розкладом дзвінків (з урахуванням винятків дати).
- Права: RLS; SELECT/UPDATE/DELETE — власник або вчитель-власник запису; INSERT/UPDATE — вчитель лише для свого журналу; anon без доступу.
- Демо-запис у базі: вівторок (weekday 2), слот 3, кабінет «[ДЕМО] 101», з 2026-09-01 до 2026-12-24.

### 4.16 lesson_plan_items (тематичний план) **(реалізовано T-073, застосовано 2026-12-11)**
| id | uuid PK | NN |
| journal_id | FK → journals, cascade | NN |
| term_id | FK → terms | NN |
| position | integer ≥ 1 | NN |
| topic | text | NN |
| work_type | enum `work_type`, NULL | NULL |
Унікальність: (journal_id, term_id, position). Теми вводяться в застосунку списком або вставкою з тексту (T-077, картка ще не написана). Пункт плану може мати тип «контрольна/самостійна»: урок, що отримає цей пункт, підсвічується.
Функції: `save_lesson_plan(p_journal_id, p_term_id, p_items jsonb)` (зберігає весь план за один виклик); `effective_topic` — обчислення фактичної теми планового уроку за правилом D8 (розділ 4.6, 10.4).

### 4.17 (зарезервовано)

### 4.18 (зарезервовано)

### 4.19 day_overrides і day_override_entries («день-заміна») **(реалізовано T-078, застосовано 2026-12-14, злито в main PR #41 19.12.2026)**
`day_overrides`: id, teacher_id (FK → profiles), day (date), created_at, updated_at. Унікальність: (teacher_id, day).
`day_override_entries`: id, override_id (FK → day_overrides, cascade), slot_number (1–10), journal_id (FK → journals), room (text, NULL), state (enum `override_state`: `normal`, `cancelled`, `replaced`), note (text, NULL), **other_teacher_name** (text, 1–120 символів, дозволено лише коли `state = 'replaced'`). Унікальність: (override_id, slot_number).

Семантика: якщо для (вчитель, дата) є `day_override`, він **повністю замінює** стандартний день цієї дати (знімок: «копіювати стандарт → редагувати», функція `copy_standard_day(p_teacher_id, p_day)`). Видалення `day_override` повертає стандартний розклад. Інші дні не змінюються. Стани `cancelled` і `replaced` лишаються видимими як історія (`get_day_schedule`/`get_week_schedule` повертають `override_entry_id`, `override_state`, `override_note`). Додатковий урок у вільному слоті — це урок (`lessons`) з `kind = extra` або `substitution`, а не запис `day_override_entries`. `generate_lessons` переносить стан `cancelled`/`replaced` оверайда на сам урок і ставить `lessons.status_from_override = true` (розділ 4.6); права й RLS перевірено в живій базі 2026-12-19 — RLS увімкнено, політики `TO authenticated`, `anon` без доступу.

### 4.20 bell_day_exceptions і bell_day_exception_slots **(реалізовано T-078, застосовано 2026-12-14, злито в main PR #41 19.12.2026)**
`bell_day_exceptions`: day (date PK), name (text, NULL), created_at, updated_at.
`bell_day_exception_slots`: day (FK, cascade), slot_number (1–10), starts_at, ends_at. Унікальність: (day, slot_number).
Виняток на дату замінює розклад дзвінків лише цього дня (скорочені уроки) і не змінює `bell_slots`. Виняток має описувати всі слоти, які використовуються цього дня. Функція `get_bell_schedule(p_day)` повертає ефективні слоти дати (`slot_number`, `starts_at`, `ends_at`, `is_exception`, `term_id`) — перевірено в живій базі 2026-12-19.

### 4.21 topic_marks (ручні підсумкові значення теми) **(T-105, ПРОПОНУЄТЬСЯ — склад полів не остаточний, див. 14.6, п. 5)**
| поле | тип | |
|---|---|---|
| id | uuid PK | NN |
| lesson_id | FK → lessons, on delete cascade; **контрольний урок, що завершує тему** (`work_type = 'control'`) | NN |
| student_id | FK → students | NN |
| manual_topic_grade | smallint, 1–12 | NULL |
| manual_notebook_grade | smallint, 1–12; override «Зошит» — **під питанням, див. 14.6 п. 5** | NULL |
| manual_behavior_grade | smallint, 1–12; override «Повед.» — **під питанням, див. 14.6 п. 5** | NULL |
| manual_homework_grade | smallint, 1–12; override «Д/З» — **під питанням, див. 14.6 п. 5** | NULL |
| makeup_grade | smallint, 1–12 | NULL |
Унікальність: (lesson_id, student_id). Обмеження: `lesson_id` має вказувати на урок із `work_type = 'control'` (перевіряє тригер, бо `CHECK` не може звертатись до іншої таблиці).

- `manual_topic_grade` — ручне значення колонки «Тема» (ціле число), яке перемагає обчислене `round(сер.)`. Підтверджено карткою T-105.
- `manual_notebook_grade`, `manual_behavior_grade`, `manual_homework_grade` — ручні значення «Зошит»/«Повед.»/«Д/З», які так само перемагають обчислене. Джерело — `DECISIONS.md` D13, «Addition 2» (2026-12-27): «Зошит, Повед., Д/З: pre-filled by an algorithm… the teacher sets the final value by hand and it replaces the default». Картка T-105.md (розділ «Confirmed formulas») цього явно не підтверджує для цих трьох колонок, лише для «Тема» — тому ці три стовпці поки ПРОПОНУЄТЬСЯ і позначені питанням у 14.6 п. 5.
- Для будь-якого з п'яти полів: рядка (або значення) немає → показується обчислене значення. Очищення вручну = видалення значення (повертає обчислене), не нова команда.
- `makeup_grade` — оцінка за перескладання контрольної роботи (поле відкривається з «сер.»); бере участь у формулі «сер.» з вагою `control_weight` замість початкової оцінки `assessments.kind = 'control'`, яка не видаляється й лишається видимою у вікні уроку. «н» самого контрольного уроку не змінюється.
- Рядок без жодного зі значень не створюється (застосунок видаляє порожній рядок після очищення всіх полів).

### 4.22 summary_marks (семестрові й річні підсумки) **(T-105, ПРОПОНУЄТЬСЯ)**
| поле | тип | |
|---|---|---|
| id | uuid PK | NN |
| journal_id | FK → journals, on delete cascade | NN |
| student_id | FK → students | NN |
| term_id | FK → terms, on delete cascade | NULL |
| school_year | smallint | NULL |
| value | smallint, 1–12 | NN |
Обмеження: рівно одне з `term_id`/`school_year` заповнене (`CHECK`, «summary_marks_scope_xor»). Унікальність: (journal_id, student_id, term_id) де `term_id` не NULL; (journal_id, student_id, school_year) де `school_year` не NULL (часткові унікальні індекси).

- `term_id` заповнене → це «I семестр»/«II семестр» (яке саме — видно з `terms.number`). `school_year` заповнене → це «Рік».
- Усі три значення вводить вчитель вручну (підтверджено власником, картка T-105): формул для них поки немає (див. 14.3, відкрите питання). Видалення рядка = порожня клітинка.

### 4.23 grade_formulas (формули підсумкових колонок) **(T-105, ПРОПОНУЄТЬСЯ — формульний редактор не підтверджено власником)**
| поле | тип | |
|---|---|---|
| id | uuid PK | NN |
| teacher_id | FK → profiles, on delete cascade | NN |
| metric | enum `grade_formula_metric`: `notebook` («Зошит»), `behavior` («Повед.»), `homework` («Д/З»), `average` («сер.») | NN |
| expression | jsonb — дерево виразу: вузол-операнд (`{"block": "<назва блоку даних>"}` або `{"const": <число>}`) або вузол-операція (`{"op": "+"|"-"|"*"|"/", "left": …, "right": …}`); **ніколи не виконується як код**, лише інтерпретується застосунком за фіксованим переліком блоків даних (розділ 14.3) | NN |
| updated_at | timestamptz | NN |
Унікальність: (teacher_id, metric). Відсутній рядок для метрики = типова формула з картки T-105 (розділ 14.3). «Скинути типову» видаляє рядок.

Права 4.21–4.23: RLS, `TO authenticated`; вчитель — лише свої (через `journal_id`/`teacher_id`); owner — усе (як і для 4.8/4.11/4.16).

## 5. Матриця прав

S — SELECT, I — INSERT, U — UPDATE, D — DELETE. «Свої» = пов'язані з журналом, де `teacher_id = auth.uid()`.

| таблиця | owner | teacher |
|---|---|---|
| profiles | S U (лише display_name; додавання, видалення і зміна ролі — лише SQL) | S (свій), U display_name (свій) |
| classes, students, subjects | S I U D | S (з тих класів, де має журнал; subjects — усі) |
| behavior_marks | S I U D | S |
| terms, bell_slots, calendar_days, bell_day_exceptions, bell_day_exception_slots | S I U D | S |
| journals | S I U D | S (свої) |
| lessons | S I U D | S I U D (свої) |
| lesson_records | S I U D | S I U D (свої) |
| lesson_record_behavior, lesson_exits | S I D (у базі немає UPDATE-політики — запис замінюється видаленням і вставкою, перевірено 2026-12-09) | S I D (свої) |
| assessments | S I U D | S I U D (свої) |
| schedule_entries, lesson_plan_items, day_overrides, day_override_entries | S I U D | S I U D (свої) |
| topic_marks, summary_marks, grade_formulas (T-105, ПРОПОНУЄТЬСЯ) | S I U D | S I U D (свої, через journal_id/teacher_id) |

Зараз активна лише роль owner; рядки teacher підготовлені для T-050. Анонімна роль: нічого (крім `ops.keepalive()`). Права через RLS-політики. Жодного обходу RLS із клієнта.

Функції (security invoker, кожна: `revoke all … from public, anon`, `grant execute … to authenticated`; грант перевірено в живій базі 2026-12-19 — лише `authenticated` і `postgres`, `anon` ніде немає): `save_lesson_record`, `set_journal_mark`, `clear_journal_mark`, `get_day_schedule`, `get_week_schedule`, `get_journal_sequence`, `generate_lessons`, `generate_lessons_preview` (T-078), `get_bell_schedule` (T-078), `copy_standard_day` (T-078), `add_substitution_lesson` (T-094), `set_lesson_replaced` (T-094), `get_substitutions_made` (T-094), `get_lessons_replaced` (T-094), `sync_held_lessons` (T-094), `mark_lesson_held` (T-073/T-061b), `save_lesson_plan` (T-073). Тригерні функції (`enforce_board_exclusivity`, `enforce_schedule_teacher_match`, `enforce_schedule_class_slot_unique` та інші) не мають EXECUTE для клієнтських ролей. Виняток для anon: `ops.keepalive()`.

T-105 (розділ 14) не додає нових RPC-функцій: `topic_marks`, `summary_marks`, `control_weight`, `grade_formulas` — звичайні таблиці/стовпець, запис через Data API під RLS, без `eval` і без серверного обчислення формул.

## 6. Потрібні запити застосунку

1. **Список журналів, видимих поточному користувачеві** (обмежує RLS, не застосунок): клас, предмет. Навігація Журнали → Клас → Предмет → Журнал (T-060, є).
2. **Дати уроків журналу:** `lessons` за `journal_id`, за датою за спаданням.
3. **Вікно уроку:** усі активні учні класу журналу з лівим з'єднанням `lesson_records`, позначками поведінки, виходами й оцінками; `v_lesson_window`, з полями `journal_assessment_id`, `journal_value`, `journal_kind` (є).
4. **Таблиця журналу (учні × дати):** `v_lesson_window` за `journal_id` і діапазоном дат (не більше 1000 рядків за запит). Колонки — уроки зі статусами `planned` і `held` (скасовані й замінені не показуються); колонка підсвічується, якщо `work_type` не NULL. Клітинка — за правилом 4.11 (T-061).
5. **Створити урок вручну** (дата, номер, тема): вставка в `lessons` під RLS (T-063, є).
6. **Зберегти запис учня:** `save_lesson_record` (є); оцінки — прямі INSERT/UPDATE/DELETE; вибір оцінки «у журнал» — функції 4.11.
7. **Головний екран «сьогодні»:** `get_day_schedule(p_day date, p_teacher_id uuid)` (T-071, розширено T-072–T-078, реалізація повна, сигнатура звірена з живою базою 2026-12-19). Повертає по слоту: `slot_number`, `starts_at`/`ends_at` (NULL, якщо для слота немає дзвінка), `schedule_entry_id`, `journal_id`, клас (`class_id`, `class_grade`, `class_letter`), `subject_id`, `subject_name`, `teacher_id`, `room`, `lesson_id`, `lesson_status`, `lesson_kind`, `lesson_work_type`, `continuous_number` (наскрізний номер), `lesson_topic`, `effective_topic` (D8), `lesson_other_teacher_name`, і стан оверайда дня — `override_entry_id`, `override_state`, `override_note`. Порожньо для дня з `calendar_days` і для дати поза семестром; часи й розклад обчислюються за ефективним днем (розділ 10.1).
8. **Тиждень:** `get_week_schedule(p_week_start date, p_teacher_id uuid)` (T-071, розширено T-078, звірено 2026-12-19): сім календарних днів від `p_week_start`, ті самі поля, що в `get_day_schedule`, плюс `day`.
9. **Послідовність уроків предмета в класі:** `get_journal_sequence(p_journal_id uuid, p_term_id uuid)` (T-072–T-094, звірено 2026-12-19): `continuous_number`, `lesson_id`, `lesson_date`, `slot_number`, `starts_at`, `topic`, `status`, `kind`, `work_type`, `effective_topic`, `plan_item_id`, `plan_position`, `other_teacher_name`.
10. **Створення уроків на семестр:** `generate_lessons(p_term_id uuid)` (T-072–T-078, звірено 2026-12-19): повертає `created`, `skipped_exists`, `skipped_calendar`, `removed`, `kept_with_data`; ідемпотентна (розділ 10.2).
11. **Прев'ю генерації («Сформувати уроки семестру», T-076/T-078):** `generate_lessons_preview(p_term_id uuid)` — та сама логіка без запису, по одному рядку на журнал: `journal_id`, `class_grade`, `class_letter`, `subject_name`, `to_create`, `already_exist`, `skipped_calendar`, `to_remove`, `kept_with_data`.
12. **Ефективний розклад дзвінків дати** (для поля «За розкладом» у формі уроку): `get_bell_schedule(p_day date)` → `slot_number`, `starts_at`, `ends_at`, `is_exception`, `term_id`.
13. **Звіти заміщень («Заміни», T-094/T-095):** `get_substitutions_made(p_from, p_to)` — уроки, де власник замінив колегу; `get_lessons_replaced(p_from, p_to)` — уроки, де колега замінив власника. Обидва: `lesson_id`, `journal_id`, `lesson_date`, `slot_number`, `starts_at`/`ends_at`, клас, предмет, `topic`, `other_teacher_name`, `status`, `note`.
14. **Копіювати стандартний день в оверайд** («день-заміна», T-078/T-079): `copy_standard_day(p_teacher_id uuid, p_day date)` → id нового `day_override`.
15. **Експорт журналу в CSV** за період — формується в застосунку з запиту 4.
16. **Підсумкові колонки теми й семестру (T-105, ПРОПОНУЄТЬСЯ):** без нової RPC. Застосунок бере сирі дані за діапазон теми (межі — попередня й поточна контрольна робота в `get_journal_sequence`) прямими запитами до `v_lesson_window`/`lesson_records`/`assessments`, читає `topic_marks`/`summary_marks`/`grade_formulas` і рахує формули на клієнті за розділом 14.3.

## 7. Обмеження Free і seed

- Free: обмежений розмір бази, відсутність щоденних резервних копій, проєкт призупиняється при неактивності (проти цього працює `ops.keepalive()`). Точні цифри Grok звіряє з актуальною документацією.
- Резервні копії: власний експорт даних за розкладом — окреме рішення власника. Перенесення 2026-12-06 показало цінність цього рішення: старий проєкт став недоступним, відновлено лише схему й демо-дані.
- Обсяг даних мізерний (клас ~30 учнів × уроки × кілька полів; розклад — кілька десятків записів на семестр), у ліміти Free вкладаємось із запасом.
- `seed.sql` і `seed_demo.sql`: лише синтетичні дані («Учень 01»…, теми з префіксом «[ДЕМО]»). Для розкладу додається демо-семестр, розклад дзвінків (6–8 слотів), тижневий розклад і тематичний план для одного журналу.

## 8. Відповіді власника на відкриті питання

| Q | Питання | Відповідь | Статус |
|---|---|---|---|
| Q1 | Перелік позначок поведінки | 6 позначок + можливість додавати через довідник | ACCEPTED (2026-11-01) |
| Q2 | Шкала оцінок | 12-бальна; види: current, independent, control, thematic, board (розширено 2026-11-15) | ACCEPTED |
| Q3 | Перехід учнів між класами | Поки без історії (`class_id` один) | ACCEPTED |
| Q4 | Робота біля дошки | Оцінка (kind=`board`) **або** відмітка про відмову (`board_refused`) | ACCEPTED |
| Q5 | Кількість вчителів на журнал | Один вчитель на журнал | ACCEPTED |
| Q6 | Створення уроків | Наперед на весь семестр | ACCEPTED (2026-11-21) |
| Q7 | Кілька оцінок за урок | Вчитель вирішує, яку оцінку винести в клітинку, або жодної; вікно «учень × урок» з усіма параметрами | ACCEPTED (2026-11-21) |
| Q8 | Заміна та додатковий урок | Див. розділ 10 | ACCEPTED (2026-11-21/23) |
| Q9 | Розклад дзвінків | Один на семестр, виняток на дату | ACCEPTED (2026-11-21/23) |
| Q10 | Періоди | Лише семестри; канікули й вихідні — таблиця неробочих днів | ACCEPTED |
| Q11 | Наскрізний номер | Скасований і замінений урок не рахуються | ACCEPTED |
| Q12 | Виділені дати у журналі | Самостійні й контрольні роботи (тип уроку) | ACCEPTED |

### Наслідки для схеми (Q4)
- Поле `board_work` (boolean) **прибрано**.
- Додано `lesson_records.board_refused boolean default false`.
- Оцінка за роботу біля дошки ставиться в `assessments` з `kind = 'board'`.
- Правило: якщо `board_refused = true`, оцінка kind=`board` для цього учня на уроці не створюється (і навпаки — при наявності оцінки board_refused = false).

## 9. Готовність

Станом на 2026-12-19:

- **Реалізовано й застосовано на живій базі** (`jhvlgjjpwtxpxmshdqza`), звірено зі схемою через Supabase-інтеграцію 2026-12-19: ядро схеми (v1.1), безпека T-023A, виключність board, види оцінок independent/control, `in_journal` із функціями `set_journal_mark` і `clear_journal_mark` (T-069), `ops.keepalive()`, довідники розкладу `terms`, `bell_slots`, `calendar_days` (T-070), `schedule_entries` з `get_day_schedule`/`get_week_schedule` (T-071, 2026-12-08); статуси/вид/генерація уроків (T-072, PR #29, застосовано 2026-12-10); тематичний план і `effective_topic` (T-073, PR #31, застосовано 2026-12-11); тригер «відсутній без оцінок» (T-091, PR #32, застосовано 2026-12-11, реалізує O-3); наскрізна нумерація (T-092, PR #35, застосовано 2026-12-12, D5); заміни/звіти/автоматичне «проведено» (T-094, PR #36, застосовано 2026-12-13, D6, D7, стовпці `other_teacher_name`, обмеження в `lessons`); день-заміна, скорочені дзвінки, прев'ю генерації (T-078, migrations `t078_p1`…`t078_p5`, застосовано 2026-12-14; PR #41 злито в `main` як `354dac20`, 2026-12-19; стовпець `status_from_override`).
- **Нічого з описаного в контракті не лишилось нереалізованим на 2026-12-19.** Наступні картки (T-074, T-075, T-077) ще не написані і не входять у жодну версію контракту.
- **Перенесення на новий проєкт: завершено** (розділ 12; журнал — `projects/school_journal/MIGRATION_TO_NEW_SUPABASE.md` в AI_CONTEXT_HUB): кроки S0–S12 виконано. Власник у Auth із роллю `owner`, seed і демо-дані застосовано, тести `security.sql`, `in_journal.sql`, `t070_dictionaries.sql`, `t071_schedule.sql` незалежно перезапущено Claude 2026-12-09 — усі пройдено (security.sql 9/9, in_journal.sql 6/6, t070 і t071 ALL PASSED), keepalive workflow працює (змінні репозиторію, запуски зі статусом HTTP 200, anon виконує `ops.keepalive()` — перевірено SQL), старий ref замінено в документах обох репозиторіїв (school_journal PR #22, AI_CONTEXT_HUB PR #19), сигнал Grok дано.
- **T-007 на новому проєкті — виявлено прогалину, закрито 2026-12-09:** перемикач «Allow new users to sign up» лишався увімкненим від створення нового проєкту (2026-12-05) до перевірки власником 2026-12-09; «Allow manual linking» і «Allow anonymous sign-ins» увесь час були вимкнені правильно. Публічної реєстрації ніхто не використав (URL проєкту ніде не публікувався), але вікно було реальним. Власник вимкнув перемикач і зберіг налаштування 2026-12-09; Site URL і Redirect URLs також виправлено того ж дня (`https://teachersergiy-wq.github.io/school_journal/`, було `http://localhost:3000`).
- **НЕ ПЕРЕВІРЕНО цим оновленням (T-081 обмежувався текстом контракту):** повноцінний прогін поведінкових RLS-тестів для owner/anon/без профілю після T-072–T-078 (T-023B, окреме завдання); тестові скрипти `t072_lessons.sql` і `t094_replacements.sql`, які самі виконавці не запускали.
- Історія: v1.1 ACCEPTED 2026-11-21; v1.2 ACCEPTED власником 2026-11-29; v1.3 ACCEPTED власником 2026-12-10; v1.4 ACCEPTED власником 2026-12-19.
- **Розділ 14 (T-105) — ПРОПОНУЄТЬСЯ, 2026-12-27:** не ACCEPTED; чекає відповіді власника на відкриті питання 14.6 (5 пунктів), зокрема на формульний редактор (14.4) і на обсяг ручних перемаганих колонок (14.6 п. 5), перш ніж Grok почне міграцію.

## 10. Правила розкладу, плану, нумерації та заміни

### 10.1 Ефективний день
- **Ефективний розклад дзвінків дати** = слоти `bell_day_exception_slots`, якщо для дати є виняток; інакше `bell_slots` семестру, що містить дату.
- **Ефективний розклад вчителя на дату** = записи `day_override_entries`, якщо є `day_override`; інакше `schedule_entries`, чий день тижня збігається з датою і `valid_from ≤ дата ≤ valid_to` (або `valid_to` NULL). Дати з `calendar_days` не мають уроків.
- Час уроку = час слота з ефективного розкладу дзвінків дати.

### 10.2 Створення уроків (`generate_lessons`)
- Ідемпотентна функція на семестр: для кожної дати семестру й кожного запису ефективного розкладу створює урок `planned`, якщо уроку з таким (журнал, дата, слот) ще немає.
- Не змінює й не видаляє уроки, в яких уже є дані (записи, оцінки, проведена тема). Дні з `calendar_days` пропускає.
- Дії над днем (скасувати, замінити, перенести) виконуються через `day_override`; функція приводить уроки цього дня у відповідність до ефективного розкладу. Урок з даними ніколи не видаляється: його позначають `cancelled` або `replaced` за вибором вчителя.

### 10.3 Два номери уроку (D5)
Контракт розрізняє **два різні показники**, які не можна плутати:
1. **Слот за розкладом дзвінків** (`lessons.lesson_number`, 1–10, форма «За розкладом»). Є в кожного уроку завжди, вводиться вчителем при створенні, вибирається зі слотів ефективного розкладу дзвінків дати (`get_bell_schedule`).
2. **Наскрізний номер «№N»** — обчислюваний, не зберігається: порядковий номер серед уроків журналу в межах навчального року (а не лише семестру — другий семестр триває нумерацію далі, не починає заново), зі `status` у (`planned`, `held`) і `kind = regular`, впорядкованих за (`lesson_date`, `lesson_number`). `cancelled`, `replaced`, `extra` і `substitution` в нумерації не беруть участі й номера не мають.
Наскрізний номер, номер уроку в дні (`lesson_number`), дата й час початку — чотири різні показники.
Приклад: «23 урок — 24.10.2026 — №3 [10:30] — тема "Квадратні рівняння"».

### 10.4 Тематичний план і зсув тем (D7, D8)
- Кожен звичайний плановий урок (`kind = regular`) займає один пункт плану **за позицією** серед запланованих уроків журналу — незалежно від того, порожнє поле теми чи вчитель уже ввів власний текст (D8 §1).
- **Яка тема показується:** якщо `topic` порожній — показується тема пункту плану на цій позиції (`effective_topic`, це лише дефолт); якщо вчитель ввів текст — показується саме він, тема плану ховається (D8 §2). Це діє і для щойно проведеного уроку, і після перемикання `extra → regular` (D8 §3).
- Коли урок проведено, `topic` і `plan_item_id` фіксуються і більше не змінюються зсувом; `mark_lesson_held`/`sync_held_lessons` ніколи не перезаписують уже введену тему — заповнюють тему плану лише тоді, коли поле порожнє.
- **Мене замінили (`status = replaced`) або скасовано (`status = cancelled`):** урок виходить із впорядкованого переліку плану, тож пункт плану, який він мав зайняти, переходить на наступний запланований урок цього журналу, а решта пунктів зсувається на урок пізніше; наскрізні номери наступних уроків зменшуються на один.
- **Додатковий урок у тому ж журналі** (`kind = extra`): тема вводиться вручну, **не** займає пункт плану і **не** зсуває теми інших уроків (D7 §1 — скасовує попередню поведінку, де extra брав наступну тему). Наскрізного номера extra-урок не отримує.
- **Перемикання `extra → regular`:** урок стає звичайним плановим, займає пункт плану за позицією, отримує наскрізний номер; уведений вручну текст лишається видимим, якщо не порожній (D8 §3), інакше показується тема плану (D7 §2, уточнено D8).
- **Перемикання `regular → extra`:** номер зникає, тема лишається тою, що показувалась (D7 §2); пункт плану, який звільнився, повертається до впорядкованого переліку — наступні теми зсуваються на урок раніше.
- **Проведений урок** зберігає тему, яку вже показував, незалежно від подальшої зміни `kind` (D7 §3); змінюється лише номер.
- **Заміна за іншого вчителя** (`kind = substitution`): урок із власною темою в журналі «клас + предмет» під ім'ям власника; поза планом; нічого не зсуває. Ім'я колеги, якого замінили — `lessons.other_teacher_name` (обов'язково), вільна примітка — `lessons.note` (поле «хто провів» розглядається з T-050).

### 10.5 Приклад приймання
Алгебра 9 клас, середа, 3-й урок має тему T23 за планом. Урок замінено: у слоті вільно, урок видимий як `replaced`. Наступний урок алгебри 9 класу отримує T23, наступний за ним — T24 і так далі. Наскрізні номери наступних уроків зменшуються на один. Проведені раніше уроки не змінюються. Додаємо додатковий урок: тема вводиться вручну, пункти плану не зсуваються (D7).

### 10.6 Автоматичне «проведено» (D6.6, T-094)
Урок зі `status = planned` і `kind` у (`regular`, `extra`, `substitution`) стає `held`, коли ОБИДВІ умови виконані: (1) його дата й час кінця слота вже минули (часовий пояс `Europe/Kyiv`); (2) хоч один учень має позначку — будь-яку оцінку, або рядок `lesson_records` із заповненим полем (`is_absent`, `homework`, `has_notebook`, `has_textbook`, `not_taking_notes`, `board_refused`, `late_minutes`), або позначку поведінки, або вихід. Порожній рядок запису не рахується. Функція `sync_held_lessons(p_journal_id)` виконує це для одного журналу (або всіх, якщо параметр NULL) і повертає кількість змінених уроків; тригери на вставку/оновлення `lesson_records`/`assessments` застосовують те саме правило до одного уроку одразу після запізнілого внесення позначок. Ручна кнопка «Позначити проведеним» (`mark_lesson_held`) лишається для уроків, проведених без жодної позначки. `cancelled` і `replaced` ніколи не стають `held` автоматично.

### 10.7 Заміни і заступництво (D6.1–D6.5, T-094)
- **Я замінив колегу (`kind = substitution`):** урок у моєму журналі цього класу й предмета, з `other_teacher_name` — ім'ям колеги, якого я замінив. У журналі колеги не показується. Наскрізного номера немає.
- **Колега замінив мене (`status = replaced`):** урок не показується в моєму списку й сітці, але лишається в базі з `other_teacher_name` — ім'ям колеги, який замінив (необов'язково, якщо ще невідомо).
- **Звіти** (`get_substitutions_made`, `get_lessons_replaced`): вибірка за діапазоном дат, усі класи й предмети, з ім'ям колеги, часом слота за ефективним розкладом дзвінків.
- **Список запланованих уроків і сітка журналу** показують лише уроки, які вчитель реально провів: звичайні (`planned`/`held`), додаткові й заміщення; непронумеровані позначаються пунктирною рамкою й міткою «дод.»/«зам.» без номера.

## 11. Рішення власника 2026-11-29 щодо відкритих пунктів (типові рішення затверджено)

| # | Питання | Типове рішення |
|---|---|---|
| O-1 | Два предмети одного класу в одному слоті: обмеження в `schedule_entries` (додати `class_id` або перевірку) | Додати перевірку (пропозиція Grok), без нового поля. **Реалізовано в T-071** (тригер `enforce_schedule_class_slot_unique`) |
| O-2 | Чи показувати в таблиці журналу майбутні `planned` уроки | Показувати проведені й заплановані до сьогодні; майбутні за перемикачем |
| O-3 | Чи закріплювати правило «відсутній не має оцінок» у базі (тригер) | Так, як захист від помилок застосунку. **Підтверджено власником 2026-12-10 (варіант а); реалізовано T-091, застосовано 2026-12-11** (тригери `lesson_records_absent_without_assessments`, `assessments_absent_without_assessments`) |
| O-4 | Субота: чи мають бути уроки (weekday 6–7) | Дозволено, якщо в розкладі є записи |
| O-5 | Хто провів замінений урок: потрібне поле | Початково — текстова примітка `lessons.note`. **Замінено рішенням D6.5 (2026-12-12), реалізовано T-094:** структурний стовпець `lessons.other_teacher_name` (та `day_override_entries.other_teacher_name` для T-078). `note` лишається вільним текстом для всього іншого. |

## 12. Перенесення на новий проєкт Supabase (нове у v1.3)

### 12.1 Причина і обсяг
Доступ до попереднього проєкту втрачено. Важливих даних у ньому не було, тому відновлено лише схему (міграції з репозиторію) і демо-дані. Новий проєкт: ref `jhvlgjjpwtxpxmshdqza`, регіон eu-west-2, створено 2026-12-06. Покроковий план і журнал виконання ведуться в окремому файлі `MIGRATION_TO_NEW_SUPABASE.md` (репозиторій AI_CONTEXT_HUB, `projects/school_journal/`).

### 12.2 Застосовані міграції (нова база, 2026-12-06)
| Пакет | Міграція | Примітка |
|---|---|---|
| M1 | `core_schema`, `save_lesson_record_rpc`, `v_lesson_window`, `handle_new_user` | 11 таблиць `public`, RLS на всіх |
| M2 | `security_hardening` (20261101232000), `board_exclusivity` | RLS перевірено: `rowsecurity = true` для всіх 11 таблиць |
| M3 | `assessment_kinds_independent_control`, `revoke_trigger_fn_execute`, `keepalive` (20261118000100), `assessment_in_journal` | `ops.keepalive()` перевірено, відповідь без помилки |
| T-070 | `schedule_dictionaries` | `terms`, `bell_slots`, `calendar_days` створено, 0 рядків |
| T-023C | `revoke_private_fn_execute` (20261206120000) | Grok; виправлення п. 11 у `security.sql`, застосовано 2026-12-06 |
| S8 | `seed.sql`, `seed_demo.sql` | classes 1, students 10, subjects 2, behavior_marks 6, journals 1, lessons 5, lesson_records 50, assessments 8 (станом на S8; станом на 2026-12-09 — 10, два додано тестовими прогонами T-069/T-071), terms 1, bell_slots 7, calendar_days 3 |
| S9 | тести | `security.sql` 9/9 pass, `in_journal.sql` 6/6 PASS, `t070_dictionaries.sql` ALL PASSED |
| S10 | keepalive workflow | Змінні репозиторію `SJ_SUPABASE_URL`, `SJ_SUPABASE_ANON_KEY`; запуски #12 (ручний) і #13: success, HTTP status: 200 (2026-12-07) |
| S11 | заміна старого ref у документах | school_journal PR #22 і AI_CONTEXT_HUB PR #19 злито (2026-12-07); історичні звіти навмисно не змінено |
| T-071 | `schedule_entries` (файл `20261208090000_schedule_entries.sql`, PR #23) | Застосовано 2026-12-08 під іменем `schedule_entries`; `btree_gist` у схемі `extensions`; демо-запис вівторок, слот 3. Тест `t071_schedule.sql` без виключень, перевірки безпеки 13/13 pass |

Пропущено як superseded (no-op `select 1;`, у файлах позначка «Do not apply»): `20261101230224_security_hardening.sql`, `20261117120000_keepalive.sql`. Рекомендація: прибрати ці файли з плану перенесення; у репозиторії їх залишено для чистоти історії git.

**Примітка щодо версій міграцій:** назви файлів вище (наприклад `20261101232000`) — це timestamp'и з історії репозиторію, збережені для читабельності. Фактичні версії в історії застосованої бази інші, оскільки Supabase присвоює версію за часом застосування, а не за іменем файлу (наприклад, `security_hardening` має версію `20261206112808`, `revoke_private_fn_execute` — `20261206210152`, `schedule_entries` — `20261208012058`; повний список — `list_migrations`). Розбіжності це не означає; звіряти застосовані міграції слід за `list_migrations`, а не за іменами файлів.

**Виявлено й виправлено 2026-12-09 (повторна перевірка Grok + Claude):** на новому проєкті «Allow new users to sign up» (T-007) лишався увімкненим від створення проєкту (2026-12-05) до цієї перевірки — контракт описував реєстрацію як вимкнену (успадковано зі старого проєкту), але для нового проєкту це налаштування забули повторити. «Allow manual linking» і «Allow anonymous sign-ins» весь час були вимкнені правильно, Confirm email — увімкнено правильно. Власник вимкнув реєстрацію й зберіг зміну 2026-12-09; одночасно виправлено Site URL і Redirect URLs (були `http://localhost:3000`, стало `https://teachersergiy-wq.github.io/school_journal/`). Ознак використання реєстрації сторонніми не знайдено.

Перенесення завершено: S0–S12 виконано. Далі міграції T-072+ приймає Claude і застосовує після сигналу власника.

Нюанс S7 (виконано): `handle_new_user` створює профіль із роллю `teacher`; роль `owner` призначено через SQL після створення користувача в Auth. Спосіб підтверджено власником 2026-12-10 (див. розділ 12.3, п. 2).

### 12.3 Уточнення власника (закрито 2026-12-10)
1. **Видимість репозиторію `school_journal`:** PUBLIC (підтверджено власником 2026-12-10; відповідає рішенню від 2026-11-02). Репозиторій ніколи не містить реальних даних учнів, service-role ключів і паролів; URL Supabase і anon-ключ вважаються відкритими за задумом.
2. **Роль owner на новій базі:** призначається SQL-запитом від власника після створення користувача в Auth (підтверджено 2026-12-10).
3. **Регіон:** новий проєкт у eu-west-2 (Лондон) замість eu-central-1 — прийнятно (підтверджено 2026-12-10).
4. **Резервні копії:** рішення про регулярний експорт даних відкладено; лишається завданням T-043 (PARTIAL), окреме рішення власника (підтверджено 2026-12-10).

## 13. Запис стартових даних із застосунку (доповнення для T-100…T-103; порядок затверджено власником 2026-12-26, D11)

Стосується лише ролі owner. Права й RLS на запис у таблиці цього розділу вже є в живій базі (перевірено 2026-12-26: гранти `authenticated` і політики). Нових таблиць і стовпців немає.

### 13.1 Запити запису
| Дані | Таблиця | Операції | Правила застосунку |
|---|---|---|---|
| Класи | `classes` | insert, update | `school_year` — з семестрів; однакові паралель + літера в році не допускаються (також коли літера порожня — база цього не перевіряє) |
| Учні | `students` | insert (пакетом), update | не видаляються, а деактивуються (`is_active = false`); дублікати ПІП у класі показуються перед збереженням |
| Предмети | `subjects` | insert, update | назва унікальна |
| Журнали | `journals` | insert | `teacher_id` = поточний користувач; видалення і зміна класу чи предмета — не в цій версії |
| Семестри | `terms` | insert, update | семестри не перетинаються; два на навчальний рік |
| Неробочі дні | `calendar_days` | upsert, delete | діапазон дат записується одним запитом |
| Дзвінки | `bell_slots` | upsert, delete | вводяться один раз на навчальний рік і одним запитом копіюються в обидва семестри (рішення 10 і структура таблиці не змінюються) |
| Винятки дзвінків | `bell_day_exceptions`, `bell_day_exception_slots` | insert, update, delete | виняток описує всі слоти дня (розділ 4.20) |
| Тижневий розклад | `schedule_entries` | лише через `set_weekly_schedule` | див. 13.2 |

Після зміни дат семестру, неробочих днів або розкладу уроки самі не змінюються: застосунок пропонує `generate_lessons_preview`, а після підтвердження — `generate_lessons`.

### 13.2 `set_weekly_schedule` (ЗАПЛАНОВАНО, T-102, Grok)
`set_weekly_schedule(p_from date, p_to date, p_entries jsonb) returns integer`; `p_entries`: `[{weekday, slot_number, journal_id, room?}]`. Security invoker, лише `authenticated`.

Однією транзакцією для розкладу поточного вчителя в межах `[p_from, p_to]`:
1. записи, що почалися раніше `p_from` і діють на `p_from` чи пізніше, закриваються датою `p_from - 1`;
2. частина таких записів після `p_to` (а також записів, що почалися в межах періоду й тривають довше) зберігається з `valid_from = p_to + 1`;
3. решта записів, що починаються в межах періоду, видаляється;
4. вставляються `p_entries` з `valid_from = p_from`, `valid_to = p_to`;
5. будь-яка накладка (вчитель або клас, O-1) скасовує все.

Повертає кількість вставлених записів. Уроків функція не змінює.

## 14. Підсумкові оцінки поза уроком (T-105, ПРОПОНУЄТЬСЯ — очікує рішення власника)

Джерело вимог: картка `tasks/T-105.md` (AI_CONTEXT_HUB), уточнення власника 2026-12-27, `DECISIONS.md` D13. Нові таблиці — 4.21–4.23, новий стовпець — `lessons.control_weight` (4.6). RPC-функцій немає (розділ 5): усе через Data API під RLS, формули рахує застосунок.

### 14.1 Що означають «підсумкові оцінки поза уроком»
Колонки «Зошит», «Повед.», «Д/З», «сер.», «Тема» (після кожної контрольної), «Пропуски» і семестрове/річне «сер.», «I семестр», «ІІ семестр», «Рік» — це не оцінки за конкретний урок, а підсумок за діапазон уроків (тему, семестр, рік) по одному учню одного журналу. Контракт розрізняє:
- **Обчислювані клітинки** («Зошит», «Повед.», «Д/З», обчислене «сер.», «Пропуски») — рахуються на льоту з наявних `lesson_records`/`assessments` за діапазон (14.3), **але кожна з «Зошит»/«Повед.»/«Д/З» може мати ручне перемагаюче значення** (`topic_marks.manual_notebook_grade`/`manual_behavior_grade`/`manual_homework_grade`) — джерело `DECISIONS.md` D13 «Addition 2», поки не підтверджено карткою T-105.md, див. 14.6 п. 5.
- **Ручні клітинки** — зберігаються, бо нічого не обчислюють або перемагають обчислене: `topic_marks.manual_topic_grade` («Тема»), `topic_marks.manual_notebook_grade`/`manual_behavior_grade`/`manual_homework_grade` («Зошит»/«Повед.»/«Д/З», під питанням), `topic_marks.makeup_grade` (перескладання), `summary_marks.value` («I семестр»/«ІІ семестр»/«Рік»), `lessons.control_weight` (вага W).

### 14.2 Межі теми
Тема = діапазон запланових і проведених уроків журналу (`kind = regular`, як і для наскрізної нумерації, розділ 10.3) від уроку, наступного за попередньою контрольною роботою (або від початку навчального року/семестру для першої теми — підтверджено власником), до найближчого уроку з `work_type = 'control'` включно. Межі теми обчислює застосунок із `get_journal_sequence`, не нова функція.

### 14.3 Формули (підтверджено власником 2026-12-27, картка T-105)
N — кількість уроків теми, відвіданих учнем (пропущені уроки не входять у N). Домашнє завдання вважається заданим на кожному уроці теми — окремого показника «уроків із Д/З» немає, рахують завжди від N.

- **Зошит** = 4 × (зошит + ведення записів + Д/З виконано) / N. Непозначене `has_notebook`/`not_taking_notes` рахується як «так»; непозначене домашнє рахується виконаним; `partial` = 0.5.
- **Повед.** = 12 × (уроків без зауважень)/N. Зауваження = позначка поведінки або відмова біля дошки; запізнення й виходи не рахуються.
- **Д/З** = 12 × (Д/З виконано)/N; `partial` = 0.5.
- **сер.** = (W × контрольна + сума оцінок за урок) / (W + кількість оцінок за урок). W = `lessons.control_weight`, типово 1.5. Лише контрольна (без оцінок за урок) → «сер.» = контрольна. Без контрольної → середнє оцінок за урок. Без жодної оцінки → порожньо. Одна десяткова. Оцінка за урок = оцінка в клітинці журналу (самостійні входять, контрольна — ні).
- **Тема** (клітинка): дефолт — `round(сер.)` (0.5 вгору), мінімум 1; якщо `topic_marks.manual_topic_grade` заповнено — показується воно.
- **Перескладання:** `topic_marks.makeup_grade`, якщо заповнене, бере участь у «сер.» теми замість оцінки з `assessments.kind = 'control'` цього уроку (яка нікуди не зникає й лишається видимою у вікні уроку); «н» контрольного уроку перескладання не знімає.

### 14.4 Формульний редактор (пропозиція Claude, НЕ підтверджено власником)
Один набір формул на вчителя (`grade_formulas`, 4.23): по одному рядку на метрику («Зошит», «Повед.», «Д/З», «сер.»; рядка немає → типова формула з 14.3). Дерево виразу — лише `+ − × ÷`, дужки (вкладеність дерева) і числа між заздалегідь визначеними **блоками даних**, без `eval`: `withNotebook`, `wrote`, `homeworkDone`, `N`, `noRemarksCount`, `controlGrade` (або `makeupGrade`, якщо є), `lessonGradesSum`, `lessonGradesCount`, `W`. Перегляд — на одному обраному учневі перед збереженням. Скидання до типової — видалення рядка. Потрібне підтвердження власника: чи взагалі потрібен редактор на цьому етапі, чи досить фіксованих формул 14.3 (і, якщо так, розділи 4.23/5 для `grade_formulas` знімаються).

### 14.5 Семестрове й річне «сер.»
Формул для цих трьох клітинок власник поки не дав (вони вводяться вручну, `summary_marks`, 4.22). Якщо згодом буде потрібна формула (наприклад, середнє «сер.» усіх тем семестру), вона зберігатиметься так само в `grade_formulas` з новими метриками — окреме уточнення контракту, не входить у цю версію.

### 14.6 Відкриті питання власнику (блокують міграцію Grok)
1. «Пропуски» — це «н» лише в межах одного семестру (на кінці кожного семестру своя клітинка), чи накопичувально з початку року?
2. N = 0 (учень пропустив усі уроки теми): усі обчислювані клітинки теми порожні — підтвердити.
3. Чи потрібен формульний редактор (14.4) зараз, чи досить фіксованих формул 14.3 на першу чергу (спрощує T-105 і Grok, і Codex)?
4. Межа першої теми року/семестру: «від початку навчального року» — це перший запланований урок журналу, чи перший урок конкретного семестру (для теми, що починається в другому семестрі)?
5. **Розбіжність між джерелами, знайдена Claude 2026-12-27:** `DECISIONS.md` D13 «Addition 2» каже, що «Зошит», «Повед.», «Д/З» — так само, як «Тема» — мають ручне значення, яке перемагає обчислене («the teacher sets the final value by hand and it replaces the default»). Картка `tasks/T-105.md` (розділ «Confirmed formulas») цього не згадує: там ручний override є лише для «Тема» і для перескладання контрольної. Чи справді потрібне ручне перемагаюче значення для всіх трьох («Зошит», «Повед.», «Д/З»), чи D13 Addition 2 стосувалася лише того, що ці три пре-заповнюються алгоритмом (а не того, що їх можна замінити вручну)? Якщо перемагаюче значення таки потрібне — підтвердити шкалу (ціле число 1–12, як «Тема», чи щось інше) і чи є в нього те саме правило округлення.

До відповіді власника на ці 5 пунктів Grok міграцію T-105 не починає (розділ 9).
