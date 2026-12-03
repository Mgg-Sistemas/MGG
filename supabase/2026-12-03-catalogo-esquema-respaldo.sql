begin;
create or replace function public.catalogo_esquema_respaldo()
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog
as $fn$
begin
  if auth.uid() is null or not coalesce(exists (select 1 from public.usuarios u where u.id=auth.uid() and u.estado='activo' and (u.role='admin' or public.puede_modulo('respaldo','lectura'))), false) then
    raise exception 'Se requiere el permiso de respaldo.' using errcode = '42501';
  end if;

  return (
    select coalesce(jsonb_agg(to_jsonb(r) order by r.esquema, r.nombre), '[]'::jsonb)
    from (
      select n.nspname as esquema, c.relname as nombre, c.relkind::text as clase,
        obj_description(c.oid, 'pg_class') as comentario,
        c.relrowsecurity as rls, c.relforcerowsecurity as rls_forzada,
        case when c.relkind in ('v','m') then pg_get_viewdef(c.oid, true) end as vista,
        (
          select coalesce(jsonb_agg(jsonb_build_object(
            'nombre', a.attname, 'tipo', format_type(a.atttypid, a.atttypmod),
            'nullable', not a.attnotnull and not t.typnotnull,
            'predeterminado', pg_get_expr(d.adbin,d.adrelid),
            'identidad', a.attidentity, 'generada', a.attgenerated,
            'comentario', col_description(c.oid,a.attnum)
          ) order by a.attnum), '[]'::jsonb)
          from pg_attribute a
          join pg_type t on t.oid=a.atttypid
          left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum
          where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped
        ) as columnas,
        (
          select coalesce(jsonb_agg(jsonb_build_object(
            'nombre', k.conname, 'tipo', k.contype, 'definicion', pg_get_constraintdef(k.oid),
            'columnas', array(select a.attname from unnest(k.conkey) with ordinality ck(num, pos)
              join pg_attribute a on a.attrelid=k.conrelid and a.attnum=ck.num order by ck.pos),
            'destino', case when k.contype='f' then ns.nspname||'.'||tc.relname end
          ) order by k.conname), '[]'::jsonb)
          from pg_constraint k
          left join pg_class tc on tc.oid=k.confrelid
          left join pg_namespace ns on ns.oid=tc.relnamespace
          where k.conrelid=c.oid
        ) as restricciones,
        array(select pg_get_indexdef(i.indexrelid) from pg_index i where i.indrelid=c.oid order by i.indexrelid) as indices,
        array(select pg_get_triggerdef(t.oid) from pg_trigger t where t.tgrelid=c.oid and not t.tgisinternal order by t.tgname) as triggers,
        (
          select coalesce(jsonb_agg(jsonb_build_object(
            'nombre', p.policyname, 'modo', p.permissive, 'roles', p.roles, 'operacion', p.cmd,
            'using', p.qual, 'check', p.with_check
          ) order by p.policyname), '[]'::jsonb)
          from pg_policies p where p.schemaname=n.nspname and p.tablename=c.relname
        ) as politicas,
        array(
          select format('%s: %s%s', case when g.grantee=0 then 'PUBLIC' else pg_get_userbyid(g.grantee) end,
            g.privilege_type, case when g.is_grantable then ' (delegable)' else '' end)
          from aclexplode(coalesce(c.relacl, acldefault(case when c.relkind='S' then 's'::"char" else 'r'::"char" end,c.relowner))) g
          order by g.grantee, g.privilege_type
        ) as permisos
      from pg_class c join pg_namespace n on n.oid=c.relnamespace
      where n.nspname in ('public','auth','storage') and c.relkind in ('r','p','v','m','f')
    ) r
  );
end;
$fn$;
revoke all on function public.catalogo_esquema_respaldo() from public, anon, authenticated;
grant execute on function public.catalogo_esquema_respaldo() to authenticated;
notify pgrst, 'reload schema';
commit;
