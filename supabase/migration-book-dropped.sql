-- Añade el estado «dropped» a los libros (idempotente).
begin;

alter table public.books drop constraint if exists books_status_check;
alter table public.books
  add constraint books_status_check
  check (status in ('to_read', 'reading', 'read', 'dropped'));

commit;

notify pgrst, 'reload schema';
