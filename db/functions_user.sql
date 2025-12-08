-- Users list function (search + sort + pagination)
CREATE OR REPLACE FUNCTION public.fn_users_list(
  p_q    text DEFAULT '',
  p_sort text DEFAULT 'id',
  p_order text DEFAULT 'DESC',
  p_page int DEFAULT 1,
  p_limit int DEFAULT 20
)
RETURNS TABLE (
  id int,
  username text,
  full_name text,
  email text,
  role text,
  created_at timestamptz,
  total_count bigint
)
LANGUAGE plpgsql
AS $$
DECLARE
  v_limit  int := LEAST(GREATEST(COALESCE(p_limit,20),1), 100);
  v_page   int := GREATEST(COALESCE(p_page,1), 1);
  v_offset int := (v_page - 1) * v_limit;
  v_sort text :=
    CASE lower(coalesce(p_sort,''))
      WHEN 'id' THEN 'id'
      WHEN 'username' THEN 'username'
      WHEN 'full_name' THEN 'full_name'
      WHEN 'created_at' THEN 'created_at'
      ELSE 'id'
    END;
  v_order text := CASE upper(coalesce(p_order,'')) WHEN 'ASC' THEN 'ASC' ELSE 'DESC' END;
  v_sql text;
BEGIN
  v_sql := format($f$
    WITH base AS (
      SELECT u.id::int, u.username::text, u.full_name::text, u.email::text, u.role::text, u.created_at::timestamptz
      FROM public.users u
      WHERE (
        %1$L IS NULL OR %1$L = ''
        OR u.username ILIKE '%%' || %1$L || '%%'
        OR u.full_name ILIKE '%%' || %1$L || '%%'
        OR u.email ILIKE '%%' || %1$L || '%%'
      )
    ), ranked AS (
      SELECT b.*, COUNT(*) OVER() AS total_count
      FROM base b
      ORDER BY %2$s %3$s
      OFFSET %4$s LIMIT %5$s
    )
    SELECT id, username, full_name, email, role, created_at, total_count FROM ranked
  $f$, coalesce(p_q,''), quote_ident(v_sort), v_order, v_offset, v_limit);

  RETURN QUERY EXECUTE v_sql;
END;
$$;
