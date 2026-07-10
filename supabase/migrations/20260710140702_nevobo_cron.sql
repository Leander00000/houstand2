create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

create or replace function private.put_vault_secret(
  target_name text,
  target_value text,
  target_description text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  existing_id uuid;
begin
  select secret.id
  into existing_id
  from vault.secrets secret
  where secret.name = target_name;

  if existing_id is null then
    perform vault.create_secret(
      new_secret => target_value,
      new_name => target_name,
      new_description => target_description
    );
  else
    perform vault.update_secret(
      secret_id => existing_id,
      new_secret => target_value,
      new_name => target_name,
      new_description => target_description
    );
  end if;
end;
$$;

create or replace function private.configure_nevobo_cron(
  target_project_url text,
  target_anon_jwt text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  sync_token text;
  existing_job record;
  command_text text;
begin
  if target_project_url !~ '^https://[a-z0-9-]+[.]supabase[.]co/?$' then
    raise exception 'INVALID_PROJECT_URL' using errcode = '22023';
  end if;
  if nullif(trim(target_anon_jwt), '') is null then
    raise exception 'ANON_JWT_REQUIRED' using errcode = '22023';
  end if;
  if target_anon_jwt !~ '^[A-Za-z0-9_-]+[.][A-Za-z0-9_-]+[.][A-Za-z0-9_-]+$' then
    raise exception 'LEGACY_ANON_JWT_REQUIRED' using errcode = '22023';
  end if;

  sync_token := encode(extensions.gen_random_bytes(32), 'hex');

  perform private.put_vault_secret(
    'houstand_project_url',
    regexp_replace(target_project_url, '/+$', ''),
    'Hou Stand 2 project URL for the daily Nevobo sync'
  );
  perform private.put_vault_secret(
    'houstand_anon_jwt',
    target_anon_jwt,
    'Hou Stand 2 public anon JWT for Edge Function gateway verification'
  );
  perform private.put_vault_secret(
    'houstand_nevobo_sync_token',
    sync_token,
    'Random credential used only by the daily Nevobo cron request'
  );

  insert into private.sync_authorization (singleton, token_hash, updated_at)
  values (true, encode(extensions.digest(sync_token, 'sha256'), 'hex'), now())
  on conflict (singleton) do update
  set token_hash = excluded.token_hash,
      updated_at = now();

  for existing_job in
    select job.jobid from cron.job job where job.jobname = 'houstand-nevobo-sync'
  loop
    perform cron.unschedule(existing_job.jobid);
  end loop;

  command_text := $command$
    select net.http_post(
      url := (
        select decrypted_secret
        from vault.decrypted_secrets
        where name = 'houstand_project_url'
      ) || '/functions/v1/nevobo-sync',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || (
          select decrypted_secret
          from vault.decrypted_secrets
          where name = 'houstand_anon_jwt'
        ),
        'apikey', (
          select decrypted_secret
          from vault.decrypted_secrets
          where name = 'houstand_anon_jwt'
        ),
        'x-sync-token', (
          select decrypted_secret
          from vault.decrypted_secrets
          where name = 'houstand_nevobo_sync_token'
        )
      ),
      body := jsonb_build_object('action', 'sync-all')
    );
  $command$;

  perform cron.schedule('houstand-nevobo-sync', '0 4 * * *', command_text);
end;
$$;

revoke all on function private.put_vault_secret(text, text, text)
from public, anon, authenticated, service_role;
revoke all on function private.configure_nevobo_cron(text, text)
from public, anon, authenticated, service_role;
