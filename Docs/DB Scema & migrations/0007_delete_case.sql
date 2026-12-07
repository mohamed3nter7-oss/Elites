-- 0007: Delete a case for good.
-- Called only by the Express API (service role) after it has checked the caller.
-- Removes the case and everything under it: runs and their results, files, pages,
-- chunks, events, notes, chat and citations. The API removes the stored originals.
--
-- Order matters: runs first (so the "frozen selection" trigger finds no live run when
-- run_documents rows go), then documents (run_documents -> case_documents is NO ACTION),
-- then the case (notes and chat cascade from it).

create or replace function public.delete_case(p_case_id uuid, p_owner_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform 1 from public.cases where id = p_case_id and owner_id = p_owner_id for update;
  if not found then
    raise exception 'delete_case: case not found' using errcode = 'no_data_found';
  end if;

  if exists (select 1 from public.runs
              where case_id = p_case_id and status in ('queued', 'running')) then
    raise exception 'delete_case: a task is still running' using errcode = 'object_in_use';
  end if;

  delete from public.runs where case_id = p_case_id;
  delete from public.case_documents where case_id = p_case_id;
  delete from public.cases where id = p_case_id;

  insert into public.audit_events (owner_id, case_id, event, entity_type, entity_id)
  values (p_owner_id, p_case_id, 'case_deleted', 'case', p_case_id);
end;
$$;

revoke all on function public.delete_case(uuid, uuid) from public, anon, authenticated;
grant execute on function public.delete_case(uuid, uuid) to service_role;
