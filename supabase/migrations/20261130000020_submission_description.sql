-- Опис роботи від студента: що треба зробити і як здавати. Показується біля прикладу після схвалення.
-- Можна запускати повторно.
alter table submissions add column if not exists description text not null default '';
alter table submissions drop constraint if exists submissions_description_len;
alter table submissions add constraint submissions_description_len check (char_length(description) <= 8000);
