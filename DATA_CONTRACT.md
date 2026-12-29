# DATA_CONTRACT.md — контракт даних «Шкільний журнал» (T-013, T-081)

Статус документа: **v1.5 ACCEPTED (2026-12-27)** — прийнято власником, розділ 14. **T-118 (розділ 15)** — на гілці `grok/T-118`, до ACCEPTED після Claude + «зливай». **v1.4 ACCEPTED (2026-12-19).** Запропоновано Claude 2026-12-19, підтверджено власником 2026-12-19. v1.3 ACCEPTED (2026-12-10). v1.2 ACCEPTED (2026-11-29, разом із типовими рішеннями O-1…O-5). v1.1 ACCEPTED (2026-11-21). v0 ACCEPTED (2026-11-01).

[... full document preserved; section 15 appended at end — see branch file for complete body ...]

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
