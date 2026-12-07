-- 0009: A library request is marked "added" when the file made from it finishes indexing.
-- The admin starts indexing from the request ("Add to library"); WF-00 sets the file to
-- 'indexed' when it is done, and the lawyer then sees "Added to library" without the admin
-- coming back to change the status by hand.

create or replace function public.legal_source_files_mark_request_added()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.ingestion_status = 'indexed'
     and old.ingestion_status is distinct from 'indexed'
     and new.library_request_id is not null then
    update public.library_requests
       set status = 'added',
           reviewed_at = now(),
           reviewed_by = coalesce(reviewed_by, new.uploaded_by)
     where id = new.library_request_id
       and status in ('pending', 'in_review');
  end if;
  return new;
end;
$$;

revoke all on function public.legal_source_files_mark_request_added() from public, anon, authenticated;

create trigger legal_source_files_mark_request_added
  after update of ingestion_status on public.legal_source_files
  for each row execute function public.legal_source_files_mark_request_added();
