begin;

alter table public.invitation_events drop constraint invitation_events_type_check;
alter table public.invitation_events add constraint invitation_events_type_check check(type in ('sent','sent_undone','opened','rsvp','skipped','failed','resumed','copy_requested','link_copy_requested','delivery_corrected','reminder_sent','whatsapp_opened','whatsapp_not_sent'));

create or replace function private.invitation_sendable(p_guest public.guests,p_event public.events)
returns void language plpgsql set search_path='' as $$
begin
  if p_guest.opted_out then raise exception 'contact_not_authorized' using errcode='42501'; end if;
  if p_event.status<>'active' or p_event.deleted_at is not null or clock_timestamp()<p_event.session_opens_at or clock_timestamp()>=p_event.session_closes_at or (p_event.rsvp_deadline is not null and clock_timestamp()>=p_event.rsvp_deadline) then raise exception 'sending_closed' using errcode='22023'; end if;
end;
$$;

insert into public.message_templates(event_id,name,body)
select e.id,'Recordatorio amable',E'Hola {nombre} 🌿\n\nEstamos organizando los últimos detalles del encuentro. Nos ayudaría mucho recibir la confirmación de asistencia de tu invitación.\n\nPodés responder desde acá: {link}\n\n¡Gracias!'
from public.events e where e.deleted_at is null and not exists(select 1 from public.message_templates t where t.event_id=e.id and t.name='Recordatorio amable' and t.archived_at is null);

create or replace function private.seed_invitation_template()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  insert into public.message_templates(event_id,name,body) values
    (new.id,'Una invitación especial',E'Hola {nombre} 🌿\n\nQueremos compartir un momento especial con vos.\n📅 {fecha}\n📍 {lugar}\n\nTu invitación personal: {link}\nRespondé antes del {fecha_limite}.\n\n¡Nos va a encantar encontrarnos!'),
    (new.id,'Recordatorio amable',E'Hola {nombre} 🌿\n\nEstamos organizando los últimos detalles del encuentro. Nos ayudaría mucho recibir la confirmación de asistencia de tu invitación.\n\nPodés responder desde acá: {link}\n\n¡Gracias!');
  return new;
end;
$$;

create function public.list_invitation_recipients(p_event_id uuid,p_search text default '',p_filter text default 'all',p_page integer default 0,p_page_size integer default 25)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb; available boolean;
begin
  if not public.has_event_permission(p_event_id,'invitations.send') or not public.has_event_permission(p_event_id,'guests.contact_read') then raise exception 'forbidden' using errcode='42501'; end if;
  if p_search is null or char_length(p_search)>160 or p_filter is null or p_filter not in ('all','not_sent','sent','unanswered','confirmed') or p_page is null or p_page<0 or p_page>100000 or p_page_size is null or p_page_size<1 or p_page_size>10000 then raise exception 'invalid_filters' using errcode='22023'; end if;
  select e.status='active' and e.deleted_at is null and clock_timestamp()>=e.session_opens_at and clock_timestamp()<e.session_closes_at and (e.rsvp_deadline is null or clock_timestamp()<e.rsvp_deadline) into available from public.events e where e.id=p_event_id;
  with recipients as materialized (
    select g.id as guest_id,g.full_name,g.phone,g.party_size,g.rsvp_status,g.opted_out,
      (select max(i.sent_at) from public.invitations i where i.guest_id=g.id) as sent_at,
      coalesce(l.open_count,0) as open_count,
      case when g.phone is null then 'missing' when public.is_valid_guest_phone(g.phone) then 'valid' else 'invalid' end as phone_state
    from public.guests g left join public.invitations l on l.guest_id=g.id and l.channel='link'
    where g.event_id=p_event_id and (p_search='' or g.full_name ilike '%'||p_search||'%' or g.phone like '%'||p_search||'%')
  ), filtered as materialized (
    select * from recipients r where p_filter='all' or (p_filter='not_sent' and r.sent_at is null) or (p_filter='sent' and r.sent_at is not null) or (p_filter='unanswered' and r.rsvp_status='pending') or (p_filter='confirmed' and r.rsvp_status='yes')
  ), paged as (select * from filtered order by lower(full_name),guest_id limit p_page_size offset p_page*p_page_size)
  select jsonb_build_object('available',coalesce(available,false),'total',(select count(*) from filtered),'rows',coalesce((select jsonb_agg(to_jsonb(paged)) from paged),'[]'::jsonb)) into result;
  return result;
end;
$$;

create function public.record_manual_whatsapp(p_event_id uuid,p_guest_id uuid,p_outcome text,p_request_id uuid,p_template_id uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare guest_row public.guests; event_row public.events; invitation_row public.invitations; prior public.invitation_events; was_sent boolean; event_type text;
begin
  select * into event_row from public.events where id=p_event_id for update;
  if not public.has_event_permission(p_event_id,'invitations.send') or not public.has_event_permission(p_event_id,'guests.contact_read') then raise exception 'forbidden' using errcode='42501'; end if;
  select * into guest_row from public.guests where id=p_guest_id and event_id=p_event_id for update;
  if guest_row.id is null then raise exception 'guest_unavailable' using errcode='22023'; end if;
  if p_request_id is null or p_outcome is null or p_outcome not in ('opened','not_sent','sent') then raise exception 'invalid_invitation_action' using errcode='22023'; end if;
  perform private.invitation_sendable(guest_row,event_row);
  if guest_row.rsvp_status<>'pending' then raise exception 'invitation_already_responded' using errcode='22023'; end if;
  select * into prior from public.invitation_events where event_id=p_event_id and request_id=p_request_id;
  if found then
    if prior.actor_id is distinct from auth.uid() or prior.meta->>'outcome' is distinct from p_outcome or prior.meta->>'template_id' is distinct from p_template_id::text or not exists(select 1 from public.invitations i where i.id=prior.invitation_id and i.guest_id=p_guest_id) then raise exception 'invitation_request_conflict' using errcode='22023'; end if;
    return jsonb_build_object('replayed',true,'sent',p_outcome='sent');
  end if;
  perform 1 from public.profiles where user_id=auth.uid() for update;
  if (select count(*) from public.invitation_events where actor_id=auth.uid() and occurred_at>clock_timestamp()-interval '1 hour' and request_id is not null)>=200 then raise exception 'invitation_action_limit' using errcode='P0001'; end if;
  insert into public.invitations(event_id,guest_id,channel) values(p_event_id,p_guest_id,'whatsapp') on conflict(event_id,guest_id,channel) do nothing;
  select * into invitation_row from public.invitations where event_id=p_event_id and guest_id=p_guest_id and channel='whatsapp' for update;
  if p_outcome='sent' then
    if guest_row.phone is null or not public.is_valid_guest_phone(guest_row.phone) then raise exception 'invitation_invalid_phone' using errcode='22023'; end if;
    if p_template_id is null or not exists(select 1 from public.message_templates t where t.id=p_template_id and t.event_id=p_event_id and t.archived_at is null) then raise exception 'template_unavailable' using errcode='22023'; end if;
    if (select count(*) from public.invitation_events h join public.invitations i on i.id=h.invitation_id where i.guest_id=p_guest_id and h.type='sent' and h.occurred_at>clock_timestamp()-interval '1 hour')>=5 then raise exception 'invitation_guest_limit' using errcode='P0001'; end if;
    was_sent:=invitation_row.sent_at is not null;
    update public.invitations set sent_at=clock_timestamp(),delivery_confirmed_at=clock_timestamp(),sent_marked_by=auth.uid(),manual_request_id=p_request_id,status='sent',queue_state='done',template_id=p_template_id,error=null,updated_at=clock_timestamp() where id=invitation_row.id;
    update public.invitations set queue_state='done' where guest_id=p_guest_id and channel='link';
    perform private.sync_guest_invitation(p_guest_id);
    event_type:='sent';
  else
    event_type:=case when p_outcome='opened' then 'whatsapp_opened' else 'whatsapp_not_sent' end;
  end if;
  insert into public.invitation_events(invitation_id,event_id,type,request_id,actor_id,meta) values(invitation_row.id,p_event_id,event_type,p_request_id,auth.uid(),jsonb_build_object('outcome',p_outcome,'template_id',p_template_id,'resend',coalesce(was_sent,false)));
  insert into public.audit_log(event_id,actor_id,action,target,meta) values(p_event_id,auth.uid(),'invitation.'||event_type,p_guest_id,jsonb_build_object('channel','whatsapp','resend',coalesce(was_sent,false)));
  return jsonb_build_object('replayed',false,'sent',p_outcome='sent');
end;
$$;

revoke all on function public.list_invitation_recipients(uuid,text,text,integer,integer),public.record_manual_whatsapp(uuid,uuid,text,uuid,uuid) from public,anon,authenticated;
grant execute on function public.list_invitation_recipients(uuid,text,text,integer,integer),public.record_manual_whatsapp(uuid,uuid,text,uuid,uuid) to authenticated;
commit;
