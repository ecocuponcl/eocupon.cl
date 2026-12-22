select k,md5(string_agg(v,chr(10) order by v collate "C")) digest,count(*) n from (
select 'column.'||table_name k,concat_ws('|',column_name,udt_name,is_nullable,column_default) v from information_schema.columns where table_schema='public'
union all select 'policy.'||tablename,concat_ws('|',policyname,roles,cmd,qual,with_check) from pg_policies where schemaname='public'
union all select 'index.'||tablename,indexdef from pg_indexes where schemaname='public'
union all select 'function.'||proname,concat_ws('|',pg_get_function_identity_arguments(oid),prosrc,prosecdef,proconfig) from pg_proc where pronamespace='public'::regnamespace
union all select 'constraint.'||conrelid::regclass::text,pg_get_constraintdef(oid) from pg_constraint where connamespace='public'::regnamespace
union all select 'rls',relname||relrowsecurity::text from pg_class where relnamespace='public'::regnamespace and relkind='r'
) s group by k order by k;
