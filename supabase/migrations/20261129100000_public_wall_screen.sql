begin;

create or replace function public.sync_guest_wall(p_token text,p_after_revision bigint default 0,p_snapshot_revision bigint default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare gate jsonb; e public.events; result jsonb;
begin
  gate:=public.guest_invitation(p_token,'{"action":"read"}');
  if not coalesce((gate->>'ok')::boolean,false) then return gate;end if;
  select events.* into e from public.guests join public.events on events.id=guests.event_id where guests.invite_token=p_token;
  result:=private.wall_sync(e.id,p_after_revision,p_snapshot_revision);
  return result||jsonb_build_object('event',jsonb_build_object('title',e.title,'slug',e.slug,'timezone',e.timezone,'starts_at',e.starts_at));
end;
$$;

-- Only approved memories are exposed. No guest token or contact details leave this RPC.
create function public.public_wall_screen(p_slug text,p_request jsonb default '{"action":"sync"}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare e public.events; gate jsonb; result jsonb; ids jsonb; after_value bigint; snapshot_value bigint;
begin
  perform set_config('response.headers','[{"Cache-Control":"no-store"},{"Referrer-Policy":"no-referrer"}]',true);
  if length(coalesce(p_slug,''))>80 or p_slug is null or p_request is null or jsonb_typeof(p_request)<>'object' or octet_length(p_request::text)>4096 then return jsonb_build_object('ok',false,'code','invalid_request');end if;
  gate:=private.take_invitation_limit('public_wall_global',(get_byte(extensions.digest(p_slug,'sha256'),0)%64)::text,null,120);
  if not (gate->>'allowed')::boolean then return jsonb_build_object('ok',false,'code','rate_limited','retry_after',gate->'retry_after');end if;
  select * into e from public.events where slug=p_slug for share;
  if e.id is null or e.deleted_at is not null or e.status<>'active' or clock_timestamp()<e.session_opens_at or clock_timestamp()>=e.session_closes_at then return jsonb_build_object('ok',false,'code','projection_unavailable');end if;
  gate:=private.take_invitation_limit('public_wall_read',e.id::text,null,60);
  if not (gate->>'allowed')::boolean then return jsonb_build_object('ok',false,'code','rate_limited','retry_after',gate->'retry_after');end if;
  if p_request->>'action'='sync' then
    if exists(select 1 from jsonb_object_keys(p_request) k where k not in ('action','after_revision','snapshot_revision')) or (p_request ? 'after_revision' and (jsonb_typeof(p_request->'after_revision')<>'number' or p_request->>'after_revision' !~ '^[0-9]{1,15}$')) or (p_request ? 'snapshot_revision' and (jsonb_typeof(p_request->'snapshot_revision')<>'number' or p_request->>'snapshot_revision' !~ '^[0-9]{1,15}$')) then return jsonb_build_object('ok',false,'code','invalid_request');end if;
    after_value:=coalesce((p_request->>'after_revision')::bigint,0);snapshot_value:=(p_request->>'snapshot_revision')::bigint;
    result:=private.wall_sync(e.id,after_value,snapshot_value);
    return result||jsonb_build_object('can_post',false,'event',jsonb_build_object('title',e.title,'slug',e.slug,'timezone',e.timezone,'starts_at',e.starts_at));
  end if;
  if p_request->>'action'='manifest' then
    if exists(select 1 from jsonb_object_keys(p_request) k where k not in ('action','post_ids')) or jsonb_typeof(p_request->'post_ids') is distinct from 'array' then return jsonb_build_object('ok',false,'code','invalid_request');end if;
    ids:=p_request->'post_ids';if jsonb_array_length(ids)>25 or exists(select 1 from jsonb_array_elements_text(ids) id where id !~ '^[a-f0-9-]{36}$') then return jsonb_build_object('ok',false,'code','invalid_request');end if;
    select coalesce(jsonb_agg(private.wall_paths(m)),'[]'::jsonb) into result from public.wall_post_media m join public.wall_posts p on p.id=m.post_id where p.event_id=e.id and p.status='approved' and m.state='ready' and to_jsonb(p.id::text)<@ids;
    return jsonb_build_object('ok',true,'media',result,'closes_at',e.session_closes_at);
  end if;
  return jsonb_build_object('ok',false,'code','invalid_request');
end;
$$;

revoke all on function public.public_wall_screen(text,jsonb) from public,anon,authenticated;
grant execute on function public.public_wall_screen(text,jsonb) to anon,authenticated;

commit;
