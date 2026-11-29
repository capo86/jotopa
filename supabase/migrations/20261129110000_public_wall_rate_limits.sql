begin;

alter table private.invitation_rate_limits drop constraint invitation_rate_limits_scope_check;
alter table private.invitation_rate_limits add constraint invitation_rate_limits_scope_check check(scope in ('global','read','write','wall_write','wall_upload','projection_read','public_wall_global','public_wall_read'));

commit;
