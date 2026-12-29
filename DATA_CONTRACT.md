# DATA_CONTRACT.md — контракт даних «Шкільний журнал»

> **Увага (T-118):** повний текст v1.5 лишається на `main` (`DATA_CONTRACT.md`). Нижче — додаток §15 для цієї гілки. Перед merge Claude має об’єднати §15 у повний файл на `main` (або взяти збірку з артефакту `DATA_CONTRACT_T118_FULL.md` у workspace).

Статус документа: **v1.5 ACCEPTED (2026-12-27)** + **T-118 §15** (гілка `grok/T-118`, до ACCEPTED після Claude + «зливай»).

## 15. Видалення та повернення уроків (T-118, 2026-12-29)

Рішення власника 2026-12-29: видаляти проведені уроки та уроки з позначками **заборонено**.

### 15.1 Видалення `lessons`
`DELETE` з `public.lessons` відхиляє тригер `lessons_forbid_delete_held_or_marked`, якщо:
- `status = 'held'`;
- `private.lesson_has_marks(id)` істинне (оцінки, непорожні записи учнів, поведінка, виходи);
- є хоча б один рядок у `topic_marks` для цього уроку.

Стабільний підрядок помилки: **`lesson_delete_forbidden`**.

Порожні `planned` / `cancelled` / `replaced` без позначок можна видаляти (зокрема з `generate_lessons`).

Каскад з батьківських таблиць (`journals`, `classes`) також потрапляє в той самий тригер. Не послаблювати захист.

### 15.2 Генерація
`private.generate_lessons_core` вважає наявність `topic_marks` даними так само, як записи/оцінки, і не намагається видалити такі уроки.

### 15.3 RPC `restore_lesson(p_lesson_id uuid) → lesson_status`
| Поточний статус | Результат |
|---|---|
| `cancelled` / `replaced` | → `planned`; очищає `other_teacher_name`, `status_from_override`. Якщо є позначки/`topic_marks` і час уроку минув — може стати `held` через `try_hold_lesson`. |
| `held` без позначок і без `topic_marks` | → `planned` |
| `held` з позначками або `topic_marks` | помилка **`lesson_restore_forbidden`** |
| інший статус | помилка **`lesson_restore_forbidden`** |

Унікальний індекс на слот (журнал + дата + номер) виключає другий урок у тому ж місці; окремої перевірки «слот зайнятий» у RPC немає.

Права: `security invoker`; `EXECUTE` лише для `authenticated`; `anon` без доступу.

### 15.4 Коди помилок (для застосунку)
- `lesson_delete_forbidden`
- `lesson_restore_forbidden`
