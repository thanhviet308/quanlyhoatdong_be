-- User procedures

-- sp_user_create: expects password already hashed
CREATE OR REPLACE PROCEDURE public.sp_user_create(
  IN p_username text,
  IN p_password_hash text,
  IN p_full_name text,
  IN p_email text DEFAULT NULL,
  IN p_role text DEFAULT 'STUDENT'
)
LANGUAGE plpgsql
AS $$
DECLARE
  v_role text := upper(coalesce(p_role,'STUDENT'));
BEGIN
  IF v_role NOT IN ('ADMIN','TEACHER','STUDENT') THEN
    RAISE EXCEPTION 'role không hợp lệ' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO public.users(username, password_hash, full_name, email, role)
  VALUES (p_username, p_password_hash, p_full_name, NULLIF(p_email,''), v_role);
END;
$$;

-- sp_user_update: NULL parameters keep old values; password_hash optional
CREATE OR REPLACE PROCEDURE public.sp_user_update(
  IN p_id int,
  IN p_username text DEFAULT NULL,
  IN p_full_name text DEFAULT NULL,
  IN p_email text DEFAULT NULL,
  IN p_role text DEFAULT NULL,
  IN p_password_hash text DEFAULT NULL
)
LANGUAGE plpgsql
AS $$
BEGIN
  UPDATE public.users u
  SET username      = COALESCE(p_username, u.username),
      full_name     = COALESCE(p_full_name, u.full_name),
      email         = COALESCE(p_email, u.email),
      role          = COALESCE(UPPER(p_role), u.role),
      password_hash = COALESCE(p_password_hash, u.password_hash)
  WHERE u.id = p_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Không tìm thấy user' USING ERRCODE = 'P0001'; END IF;
END;
$$;

-- sp_user_delete
CREATE OR REPLACE PROCEDURE public.sp_user_delete(IN p_id int)
LANGUAGE plpgsql
AS $$
BEGIN
  DELETE FROM public.users WHERE id = p_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Không tìm thấy user' USING ERRCODE = 'P0001'; END IF;
END;
$$;

-- sp_user_change_password
CREATE OR REPLACE PROCEDURE public.sp_user_change_password(IN p_id int, IN p_password_hash text)
LANGUAGE plpgsql
AS $$
BEGIN
  UPDATE public.users SET password_hash = p_password_hash WHERE id = p_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Không tìm thấy user' USING ERRCODE = 'P0001'; END IF;
END;
$$;
